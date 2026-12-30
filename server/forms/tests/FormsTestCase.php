<?php
declare(strict_types=1);

namespace Anima\Forms\Test;

use Anima\Forms\Service\RequestLimiter;
use App\Model\Entity\Group;
use App\Model\Entity\Permission;
use App\Model\Entity\User;
use App\Test\Factory\GpgkeyFactory;
use App\Test\Factory\GroupFactory;
use App\Test\Factory\UserFactory;
use App\Test\Lib\AppIntegrationTestCase;
use App\Utility\OpenPGP\OpenPGPBackendFactory;
use Cake\Cache\Cache;
use Cake\Core\Configure;
use Cake\Event\EventManager;
use Cake\Http\Middleware\CsrfProtectionMiddleware;
use Cake\I18n\DateTime;
use Cake\Utility\Text;
use Passbolt\Folders\FoldersPlugin;
use Passbolt\Folders\Model\Entity\Folder;
use Passbolt\Folders\Test\Factory\FolderFactory;
use Passbolt\Log\LogPlugin;
use Passbolt\Metadata\MetadataPlugin;
use Passbolt\Metadata\Model\Entity\MetadataKey;
use Passbolt\Metadata\Test\Factory\MetadataKeyFactory;
use Passbolt\Metadata\Test\Factory\MetadataTypesSettingsFactory;
use Passbolt\Metadata\Test\Utility\GpgMetadataKeysTestTrait;
use Passbolt\ResourceTypes\ResourceTypesPlugin;
use Passbolt\ResourceTypes\Test\Factory\ResourceTypeFactory;
use Passbolt\SecretRevisions\SecretRevisionsPlugin;

/**
 * Cenário dos testes: Ada cria o formulário na pasta do cliente; Maki tem acesso de leitura pelo grupo da equipe.
 */
abstract class FormsTestCase extends AppIntegrationTestCase
{
    use GpgMetadataKeysTestTrait;

    protected User $ada;
    protected User $maki;
    protected Group $team;
    protected Folder $folder;
    protected MetadataKey $metadataKey;

    /**
     * @inheritDoc
     */
    public function setUp(): void
    {
        parent::setUp();
        foreach (
            [
                FoldersPlugin::class, MetadataPlugin::class, ResourceTypesPlugin::class, SecretRevisionsPlugin::class,
                LogPlugin::class,
            ] as $plugin
        ) {
            $this->enableFeaturePlugin($plugin);
        }
        (new RequestLimiter())->reset();
        Cache::clear('default'); // o banco volta ao início a cada teste, e o cache de ações do Passbolt também precisa
        // Como em produção: cada segredo precisa estar criptografado para a pessoa certa.
        Configure::write('passbolt.security.secrets.validateRecipient', true);

        $this->ada = UserFactory::make()->user()->active()->with('Gpgkeys', GpgkeyFactory::make()->withAdaKey())->persist();
        $maki = $this->getUserKeyInfo();
        $this->maki = UserFactory::make()->user()->active()->with('Gpgkeys', GpgkeyFactory::make([
            'armored_key' => $maki['armored_key'],
            'fingerprint' => $maki['fingerprint'],
        ]))->persist();
        $this->team = GroupFactory::make()->withGroupsUsersFor([$this->maki])->persist();
        $this->folder = $this->makeFolder('Cliente Um', [$this->ada]);
        $this->allow($this->folder, $this->team, Permission::READ);

        MetadataTypesSettingsFactory::make()->v5()->persist();
        $this->metadataKey = MetadataKeyFactory::make()->withCreatorAndModifier($this->ada)->withServerPrivateKey()->persist();
        ResourceTypeFactory::make()->v5Default()->persist();
        ResourceTypeFactory::make()->v5CustomFieldsStandalone()->persist();
    }

    /**
     * Envia JSON com o token CSRF no cabeçalho, como as páginas fazem.
     *
     * @param string $url Endereço
     * @param array $data Corpo
     * @return void
     */
    public function postJson($url, $data = [])
    {
        $this->jsonRequest();
        parent::postJson($url, json_encode($data));
    }

    /**
     * @param string $url Endereço
     * @param array $data Corpo
     * @return void
     */
    public function putJson($url, $data = [])
    {
        $this->jsonRequest();
        parent::putJson($url, json_encode($data));
    }

    /**
     * Em produção cada requisição é um processo novo. Aqui a aplicação reinicia no mesmo processo: sem isto os
     * ouvintes do Passbolt se acumulam, e as tabelas já abertas não recebem os que ele registra ao iniciar.
     *
     * @param array|string $url Endereço
     * @param string $method Método
     * @param array|string $data Corpo
     * @return void
     */
    protected function _sendRequest(array|string $url, string $method, array|string $data = []): void
    {
        EventManager::instance(new EventManager());
        $this->getTableLocator()->clear();
        parent::_sendRequest($url, $method, $data);
    }

    /**
     * @return void
     */
    private function jsonRequest(): void
    {
        $token = (new CsrfProtectionMiddleware())->createToken();
        $this->cookie('csrfToken', $token);
        $this->configRequest(['headers' => [
            'Content-Type' => 'application/json', 'Accept' => 'application/json', 'X-CSRF-Token' => $token,
        ]]);
    }

    /**
     * @param string $name Nome
     * @param array $owners Pessoas donas
     * @return \Passbolt\Folders\Model\Entity\Folder
     */
    protected function makeFolder(string $name, array $owners): Folder
    {
        return FolderFactory::make(['name' => $name])
            ->withPermissionsFor($owners)->withFoldersRelationsFor($owners)->persist();
    }

    /**
     * @param \Passbolt\Folders\Model\Entity\Folder $folder Pasta
     * @param \App\Model\Entity\User|\App\Model\Entity\Group $who Pessoa ou grupo
     * @param int $type Permissão
     * @return void
     */
    protected function allow(Folder $folder, User|Group $who, int $type): void
    {
        $permissions = $this->fetchTable('Permissions');
        $permissions->deleteAll(['aco_foreign_key' => $folder->id, 'aro_foreign_key' => $who->id]);
        $permissions->saveOrFail($permissions->newEntity([
            'aco' => 'Folder',
            'aco_foreign_key' => $folder->id,
            'aro' => $who instanceof User ? 'User' : 'Group',
            'aro_foreign_key' => $who->id,
            'type' => $type,
        ], ['accessibleFields' => ['*' => true], 'validate' => false]), ['checkRules' => false]);
        $relations = $this->fetchTable('Passbolt/Folders.FoldersRelations');
        $people = $who instanceof User ? [$who->id] : $this->fetchTable('GroupsUsers')->find()
            ->where(['group_id' => $who->id])->all()->extract('user_id')->toList();
        foreach ($people as $userId) {
            $key = ['foreign_model' => 'Folder', 'foreign_id' => $folder->id, 'user_id' => $userId];
            if (!$relations->exists($key)) {
                $relations->saveOrFail($relations->newEntity($key + ['folder_parent_id' => null], [
                    'accessibleFields' => ['*' => true], 'validate' => false,
                ]), ['checkRules' => false]);
            }
        }
    }

    /**
     * @param string $type Tipo
     * @param string $label Rótulo
     * @param array $extra Demais campos
     * @return array
     */
    protected function block(string $type, string $label, array $extra = []): array
    {
        return $extra + ['id' => Text::uuid(), 'type' => $type, 'label' => $label, 'help' => '', 'required' => false];
    }

    /**
     * Cria um formulário pela API, como Ada, e gera o link.
     *
     * @param array $blocks Blocos
     * @param string $name Nome
     * @return array{id: string, token: string, blocks: array}
     */
    protected function publish(array $blocks, string $name = 'Acessos do site'): array
    {
        $this->logInAs($this->ada);
        $this->postJson('/forms.json', ['folder_id' => $this->folder->id, 'name' => $name, 'blocks' => $blocks]);
        $this->assertSuccess();
        $id = $this->_responseJsonBody->id;
        $this->postJson("/forms/$id/link.json");
        $this->assertSuccess();
        $token = explode('#', $this->_responseJsonBody->link)[1];
        $this->logOut();

        return compact('id', 'token', 'blocks');
    }

    /**
     * @return void
     */
    protected function logOut(): void
    {
        $this->_session = [];
    }

    /**
     * Envio criptografado de verdade para Ada e Maki: um item por Acesso e um com as demais respostas.
     *
     * @param array $form Retorno de publish()
     * @param array $changes Campos a trocar no corpo
     * @return array
     */
    protected function submission(array $form, array $changes = []): array
    {
        $items = [];
        foreach ($form['blocks'] as $block) {
            if ($block['type'] === 'access') {
                $items[] = $this->item($block['id'], $this->accessContent($block));
            }
        }

        $questions = array_filter($form['blocks'], fn ($block) => !in_array($block['type'], ['access', 'heading']));
        if ($questions) {
            $items[] = $this->item(null, $this->answersContent());
        }

        return $changes + [
            'token' => $form['token'],
            'submission_id' => Text::uuid(),
            'metadata_key_id' => $this->metadataKey->id,
            'items' => $items,
        ];
    }

    /**
     * @param array $block Bloco Acesso
     * @return array{metadata: array, secret: array}
     */
    protected function accessContent(array $block): array
    {
        return [
            'metadata' => [
                'object_type' => 'PASSBOLT_RESOURCE_METADATA', 'name' => $block['label'],
                'username' => 'cliente', 'uris' => ['https://exemplo.com'],
            ],
            'secret' => ['object_type' => 'PASSBOLT_SECRET_DATA', 'password' => 'senha de ' . $block['label']],
        ];
    }

    /**
     * @return array{metadata: array, secret: array}
     */
    protected function answersContent(): array
    {
        $id = Text::uuid();

        return [
            'metadata' => [
                'object_type' => 'PASSBOLT_RESOURCE_METADATA', 'name' => 'Formulário: Acessos do site - 29/12/2026',
                'custom_fields' => [['id' => $id, 'type' => 'text', 'metadata_key' => 'Empresa']],
            ],
            'secret' => [
                'object_type' => 'PASSBOLT_SECRET_DATA',
                'custom_fields' => [['id' => $id, 'type' => 'text', 'secret_value' => 'Loja']],
            ],
        ];
    }

    /**
     * @param string|null $blockId Bloco
     * @param array $content Metadados e segredo legíveis
     * @param array|null $people Destinatários; padrão Ada e Maki
     * @return array
     */
    protected function item(?string $blockId, array $content, ?array $people = null): array
    {
        $people ??= [$this->ada, $this->maki];

        return [
            'block_id' => $blockId,
            'metadata' => $this->encryptTo($this->getMetadataKeyInfo()['public_key'], json_encode($content['metadata'])),
            'secrets' => array_map(fn (User $user) => [
                'user_id' => $user->id,
                'data' => $this->encryptTo($user->gpgkey->armored_key, json_encode($content['secret'])),
            ], $people),
        ];
    }

    /**
     * @param string $publicKey Chave pública
     * @param string $text Texto legível
     * @return string
     */
    protected function encryptTo(string $publicKey, string $text): string
    {
        $gpg = OpenPGPBackendFactory::get();
        $gpg->clearKeys();
        $gpg->setEncryptKeyFromFingerprint($gpg->importKeyIntoKeyring($publicKey));

        return $gpg->encrypt($text);
    }

    /**
     * Descriptografa com a chave privada de teste.
     *
     * @param string $message Mensagem
     * @param array $key Dados da chave (getMetadataKeyInfo, getUserKeyInfo ou getAdaNoPassphraseKeyInfo)
     * @return array
     */
    protected function decrypt(string $message, array $key): array
    {
        $gpg = OpenPGPBackendFactory::get();
        $gpg->clearKeys();
        $gpg->setDecryptKeyFromFingerprint($gpg->importKeyIntoKeyring($key['private_key']), '');

        return json_decode($gpg->decrypt($message), true);
    }

    /**
     * @param string $id Formulário
     * @param array $fields Campos a mudar direto no banco
     * @return void
     */
    protected function alterForm(string $id, array $fields): void
    {
        $this->fetchTable('Anima/Forms.Forms')->updateAll($fields, ['id' => $id]);
    }

    /**
     * @param string $time Momento relativo
     * @return \Cake\I18n\DateTime
     */
    protected function at(string $time): DateTime
    {
        return new DateTime($time);
    }

    /**
     * @return array Itens gravados, na ordem de criação
     */
    protected function resources(): array
    {
        return $this->fetchTable('Resources')->find()->contain(['Secrets', 'Permissions'])
            ->orderByAsc('Resources.created')->all()->toList();
    }
}
