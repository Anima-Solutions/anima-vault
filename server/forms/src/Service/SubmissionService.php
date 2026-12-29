<?php
declare(strict_types=1);

namespace Anima\Forms\Service;

use Anima\Forms\Exception\FormUnavailableException;
use Anima\Forms\Exception\StaleRecipientsException;
use Anima\Forms\Model\Entity\Form;
use App\Model\Entity\Permission;
use App\Model\Entity\User;
use App\Model\Table\PermissionsTable;
use App\Notification\Email\Email;
use App\Notification\Email\EmailSender;
use App\Notification\Email\EmailSubscriptionDispatcher;
use App\Service\Resources\ResourcesAddService;
use App\Service\Resources\ResourcesShareService;
use App\Utility\OpenPGP\OpenPGPBackendFactory;
use App\Utility\UserAccessControl;
use Cake\Event\EventManager;
use Cake\Http\Exception\BadRequestException;
use Cake\I18n\DateTime;
use Cake\Log\Log;
use Cake\ORM\Locator\LocatorAwareTrait;
use Cake\Validation\Validation;
use Exception;
use Passbolt\Metadata\Model\Dto\MetadataResourceDto;
use ReflectionFunction;

/**
 * Lado do cliente: abre o formulário e grava o envio inteiro ou nada, em nome de quem criou o formulário.
 */
class SubmissionService
{
    use LocatorAwareTrait;

    private const MESSAGE = '~^-----BEGIN PGP MESSAGE-----\r?\n\r?\n[A-Za-z0-9+/=\r\n]+-----END PGP MESSAGE-----\s*$~';

    /**
     * @param \App\Service\Resources\ResourcesShareService $share Compartilhamento do Passbolt
     * @param \Anima\Forms\Service\FormAccess $access Permissões
     */
    public function __construct(
        private readonly ResourcesShareService $share,
        private readonly FormAccess $access = new FormAccess(),
    ) {
    }

    /**
     * @param mixed $token Token do link
     * @return array Só o que a página do cliente precisa
     */
    public function open(mixed $token): array
    {
        $form = $this->find($token, false);
        $this->author($form);

        return [
            'name' => $form->name,
            'blocks' => $form->blocks,
            'now' => DateTime::now()->toIso8601String(),
        ] + (new EncryptionContext())->forForm($form->folder_id, $form->blocks);
    }

    /**
     * @param array $data Corpo do envio
     * @return void
     */
    public function submit(array $data): void
    {
        $this->assertKeys($data, ['token', 'submission_id', 'metadata_key_id', 'items']);
        if (!is_string($data['submission_id']) || !Validation::uuid($data['submission_id'])) {
            throw new BadRequestException('O envio é inválido.');
        }
        $forms = $this->fetchTable('Anima/Forms.Forms');
        $muted = $this->muteItemEmails();
        try {
            $saved = $forms->getConnection()->transactional(function () use ($forms, $data): ?array {
                $form = $this->find($data['token'], true, $data['submission_id']);
                if ($form->submission_id === $data['submission_id']) {
                    return null; // A resposta anterior se perdeu: o envio já está gravado.
                }
                $author = $this->author($form);
                $items = $this->items($form, $data['items']);
                $context = (new EncryptionContext())->forForm($form->folder_id, $form->blocks);
                $this->assertCurrent($context, $data['metadata_key_id'], $items);
                $uac = new UserAccessControl($author->role->name, $author->id);
                EventRecord::write($uac, EventRecord::SUBMITTED, $form);
                foreach ($items as $item) {
                    $this->saveItem($uac, $form, $context, $item);
                }
                $forms->saveOrFail($form->patch(
                    ['submitted' => DateTime::now(), 'submission_id' => $data['submission_id']],
                    ['guard' => false],
                ));

                return [$form, $author];
            });
        } finally {
            foreach ($muted as $dispatcher) {
                EventManager::instance()->on($dispatcher);
            }
        }
        if ($saved !== null) {
            $this->notifyAuthor(...$saved);
        }
    }

    /**
     * Um único e-mail por envio. O envio já está gravado: uma falha aqui vai para o log e não chega ao cliente.
     *
     * @param \Anima\Forms\Model\Entity\Form $form Formulário
     * @param \App\Model\Entity\User $author Autor
     * @return void
     */
    private function notifyAuthor(Form $form, User $author): void
    {
        try {
            (new EmailSender())->sendEmail(new Email($author, "Formulário respondido: $form->name", [
                'title' => 'Formulário respondido',
                'body' => ['form_name' => $form->name, 'folder_id' => $form->folder_id],
            ], 'Anima/Forms.form_submitted'));
        } catch (Exception $e) {
            Log::error("Aviso do formulário $form->id não entrou na fila de e-mails: " . $e->getMessage());
        }
    }

    /**
     * @param mixed $token Token do link
     * @param bool $lock Trava a linha até o fim da transação
     * @param string|null $submissionId Aceita um formulário respondido por este mesmo envio
     * @return \Anima\Forms\Model\Entity\Form
     */
    private function find(mixed $token, bool $lock, ?string $submissionId = null): Form
    {
        if (!is_string($token) || !preg_match('/^[A-Za-z0-9_-]{43}$/', $token)) {
            throw new FormUnavailableException();
        }
        $query = $this->fetchTable('Anima/Forms.Forms')->find()->where(['token' => $token]);
        /** @var \Anima\Forms\Model\Entity\Form|null $form */
        $form = ($lock ? $query->epilog('FOR UPDATE') : $query)->first();
        $state = $form?->state();
        if ($state === Form::SUBMITTED && $form->submission_id !== $submissionId) {
            throw new FormUnavailableException(FormUnavailableException::SUBMITTED);
        }
        if ($state !== Form::WAITING && $state !== Form::SUBMITTED) {
            throw new FormUnavailableException();
        }

        return $form;
    }

    /**
     * @param \Anima\Forms\Model\Entity\Form $form Formulário
     * @return \App\Model\Entity\User Autor, ainda ativo e com edição na pasta
     */
    private function author(Form $form): User
    {
        $author = $this->access->activeUser($form->created_by);
        if ($author === null || !$this->access->canEditFolder($author->id, $form->folder_id)) {
            throw new FormUnavailableException();
        }

        return $author;
    }

    /**
     * Confere a forma do envio. As mensagens de erro nunca citam o conteúdo recebido.
     *
     * @param \Anima\Forms\Model\Entity\Form $form Formulário
     * @param mixed $items Itens recebidos
     * @return array
     */
    private function items(Form $form, mixed $items): array
    {
        if (!is_array($items) || !array_is_list($items) || $items === []) {
            throw new BadRequestException('O envio não tem respostas.');
        }
        // Itens possíveis e se são obrigatórios. A chave vazia é o item único com as respostas fora dos Acessos.
        $allowed = [];
        foreach ($form->blocks as $block) {
            if ($block['type'] === BlocksValidator::ACCESS) {
                $allowed[$block['id']] = $block['required'];
            } elseif (BlocksValidator::isAnswer($block)) {
                $allowed[''] = ($allowed[''] ?? false) || $block['required'];
            }
        }
        $seen = [];
        foreach ($items as $item) {
            $this->assertKeys($item, ['block_id', 'metadata', 'secrets']);
            $blockId = $item['block_id'];
            if (!is_string($blockId) && $blockId !== null) {
                throw new BadRequestException('O envio é inválido.');
            }
            if ($blockId === '' || !isset($allowed[(string)$blockId]) || isset($seen[(string)$blockId])) {
                throw new BadRequestException('O envio não corresponde ao formulário.');
            }
            $seen[(string)$blockId] = true;
            $this->assertMessage($item['metadata']);
            if (!is_array($item['secrets']) || !array_is_list($item['secrets'])) {
                throw new BadRequestException('O envio é inválido.');
            }
            foreach ($item['secrets'] as $secret) {
                $this->assertKeys($secret, ['user_id', 'data']);
                $this->assertMessage($secret['data']);
            }
        }
        if (array_diff_key(array_filter($allowed), $seen) !== []) {
            throw new BadRequestException('Falta uma resposta obrigatória.');
        }

        return $items;
    }

    /**
     * @param array $context Contexto atual
     * @param mixed $metadataKeyId Chave de metadados usada pelo navegador
     * @param array $items Itens conferidos
     * @return void
     */
    private function assertCurrent(array $context, mixed $metadataKeyId, array $items): void
    {
        $expected = array_column($context['recipients'], 'user_id');
        sort($expected);
        $current = $metadataKeyId === $context['metadata_key']['id'];
        foreach ($items as $item) {
            $received = array_column($item['secrets'], 'user_id');
            sort($received);
            $current = $current && $received === $expected;
        }
        if (!$current) {
            throw new StaleRecipientsException($context);
        }
    }

    /**
     * @param \App\Utility\UserAccessControl $uac Autor do formulário
     * @param \Anima\Forms\Model\Entity\Form $form Formulário
     * @param array $context Contexto de criptografia
     * @param array $item Item conferido
     * @return void
     */
    private function saveItem(UserAccessControl $uac, Form $form, array $context, array $item): void
    {
        $secrets = array_column($item['secrets'], null, 'user_id');

        // ResourcesAddService registra um ouvinte na tabela a cada chamada: cada item usa uma instância nova.
        $this->getTableLocator()->remove('Resources');
        $resource = (new ResourcesAddService())->add($uac, MetadataResourceDto::createFromArray([
            'folder_parent_id' => $form->folder_id,
            'resource_type_id' => $context['resource_types'][$item['block_id'] === null ? 'answers' : 'access'],
            'metadata' => $item['metadata'],
            'metadata_key_id' => $context['metadata_key']['id'],
            'metadata_key_type' => 'shared_key',
            'secrets' => [['data' => $secrets[$uac->getId()]['data']]],
        ]));

        unset($secrets[$uac->getId()]);
        $this->share->share(
            $uac,
            $resource->id,
            $this->permissionChanges($form->folder_id, $resource->id, $uac->getId()),
            array_values($secrets),
        );
    }

    /**
     * Mudanças que deixam o item com as mesmas permissões da pasta.
     *
     * @param string $folderId Pasta
     * @param string $resourceId Item
     * @param string $authorId Dono atual do item
     * @return array
     */
    private function permissionChanges(string $folderId, string $resourceId, string $authorId): array
    {
        $permissions = $this->fetchTable('Permissions');
        $own = $permissions->find()->where(['aco_foreign_key' => $resourceId])->firstOrFail();
        $ownChange = ['id' => $own->id, 'delete' => true];
        $changes = [];
        foreach ($permissions->find()->where(['aco_foreign_key' => $folderId])->all() as $permission) {
            if ($permission->aro === PermissionsTable::USER_ARO && $permission->aro_foreign_key === $authorId) {
                $ownChange = ['id' => $own->id, 'type' => $permission->type];
                continue;
            }
            $changes[] = [
                'aco' => PermissionsTable::RESOURCE_ACO,
                'aco_foreign_key' => $resourceId,
                'aro' => $permission->aro,
                'aro_foreign_key' => $permission->aro_foreign_key,
                'type' => $permission->type,
            ];
        }
        if (($ownChange['type'] ?? null) !== Permission::OWNER) {
            $changes[] = $ownChange;
        }

        return $changes;
    }

    /**
     * Sem isto o Passbolt mandaria um e-mail por item a cada pessoa da pasta.
     *
     * @return array Ouvintes retirados, para devolver no fim
     */
    private function muteItemEmails(): array
    {
        $muted = [];
        foreach (EventManager::instance()->listeners(ResourcesShareService::SHARE_SUCCESS_EVENT_NAME) as $listener) {
            $target = (new ReflectionFunction($listener['callable']))->getClosureThis(); // o Cake guarda Closures
            if ($target instanceof EmailSubscriptionDispatcher) {
                EventManager::instance()->off($target);
                $muted[] = $target;
            }
        }

        return $muted;
    }

    /**
     * @param mixed $data Objeto recebido
     * @param array $keys Únicos campos aceitos, todos obrigatórios
     * @return void
     */
    private function assertKeys(mixed $data, array $keys): void
    {
        if (!is_array($data) || array_diff_key($data, array_flip($keys)) || array_diff_key(array_flip($keys), $data)) {
            throw new BadRequestException('O envio é inválido.');
        }
    }

    /**
     * @param mixed $message Mensagem OpenPGP para exatamente uma chave, sem nada fora da armadura
     * @return void
     */
    private function assertMessage(mixed $message): void
    {
        $valid = false;
        if (is_string($message) && preg_match(self::MESSAGE, $message)) {
            try {
                $info = OpenPGPBackendFactory::get()->getMessageInfo($message);
                $valid = $info['asymmetric'] && count($info['recipients']) === 1;
            } catch (Exception) {
                $valid = false;
            }
        }
        if (!$valid) {
            throw new BadRequestException('O envio tem uma resposta que não está criptografada.');
        }
    }
}
