<?php
declare(strict_types=1);

namespace Anima\Forms\Test\TestCase;

use Anima\Forms\Test\FormsTestCase;
use App\Model\Entity\Permission;
use PHPUnit\Framework\Attributes\TestDox;

class SubmissionTest extends FormsTestCase
{
    #[TestDox('FORM-14 o link ativo abre sem login, com o nome e os blocos')]
    public function testOpenWithoutLogin(): void
    {
        $blocks = [$this->block('access', 'Hospedagem', ['required' => true])];
        $form = $this->publish($blocks, 'Acessos do site');

        $this->get('/forms/r');
        $this->assertResponseOk();
        $this->assertResponseContains('/anima-forms/js/client.js');

        $this->postJson('/forms/public/open.json', ['token' => $form['token']]);
        $this->assertSuccess();
        $this->assertSame('Acessos do site', $this->_responseJsonBody->name);
        $this->assertEquals($blocks, json_decode(json_encode($this->_responseJsonBody->blocks), true));
    }

    #[TestDox('FORM-22 os itens são gravados só em v5, com a chave de metadados compartilhada')]
    public function testItemsAreV5(): void
    {
        $form = $this->publish([$this->block('access', 'Hospedagem')]);
        $submission = $this->submission($form);

        $this->postJson('/forms/public/submit.json', $submission);

        $this->assertSuccess();
        [$resource] = $this->resources();
        $this->assertSame('shared_key', $resource->metadata_key_type);
        $this->assertSame($this->metadataKey->id, $resource->metadata_key_id);
        $this->assertSame($submission['items'][0]['metadata'], $resource->metadata);
        foreach (['name', 'username', 'uri', 'description'] as $legible) {
            $this->assertNull($resource->get($legible));
        }
        $type = $this->fetchTable('Passbolt/ResourceTypes.ResourceTypes')->get($resource->resource_type_id);
        $this->assertSame('v5-default', $type->slug);
    }

    #[TestDox('FORM-23 os itens entram na pasta do formulário com as mesmas permissões dela')]
    public function testItemsInheritFolder(): void
    {
        $this->allow($this->folder, $this->team, Permission::OWNER);
        $this->allow($this->folder, $this->ada, Permission::UPDATE);
        $form = $this->publish([$this->block('access', 'A'), $this->block('access', 'B'), $this->block('access', 'C')]);

        $this->postJson('/forms/public/submit.json', $this->submission($form));

        $this->assertSuccess();
        $resources = $this->resources();
        $this->assertCount(3, $resources);
        foreach ($resources as $resource) {
            $this->assertEquals($this->permissionsOf($this->folder->id), $this->permissionsOf($resource->id));
            foreach ([$this->ada, $this->maki] as $person) {
                $this->assertSame(1, $this->fetchTable('Passbolt/Folders.FoldersRelations')->find()->where([
                    'foreign_id' => $resource->id, 'user_id' => $person->id, 'folder_parent_id' => $this->folder->id,
                ])->count());
            }
        }
    }

    #[TestDox('FORM-23 o autor que acessa a pasta por um grupo não ganha permissão própria no item')]
    public function testAuthorThroughGroup(): void
    {
        $groups = $this->fetchTable('GroupsUsers');
        $groups->saveOrFail($groups->newEntity(
            ['group_id' => $this->team->id, 'user_id' => $this->ada->id, 'is_admin' => false],
            ['accessibleFields' => ['*' => true], 'validate' => false],
        ), ['checkRules' => false]);
        $this->allow($this->folder, $this->team, Permission::OWNER);
        $this->fetchTable('Permissions')->deleteAll(['aro_foreign_key' => $this->ada->id]);
        $form = $this->publish([$this->block('access', 'A')]);

        $this->postJson('/forms/public/submit.json', $this->submission($form));

        $this->assertSuccess();
        [$resource] = $this->resources();
        $this->assertSame([$this->team->id => Permission::OWNER], $this->permissionsOf($resource->id));
        $this->assertEqualsCanonicalizing(
            [$this->ada->id, $this->maki->id],
            array_column($resource->secrets, 'user_id'),
        );
    }

    #[TestDox('FORM-25 cada Acesso vira um item próprio, legível por todos os que têm acesso à pasta')]
    public function testAccessItems(): void
    {
        $form = $this->publish([$this->block('access', 'Hospedagem'), $this->block('access', 'Instagram')]);

        $this->postJson('/forms/public/submit.json', $this->submission($form));

        $this->assertSuccess();
        $names = [];
        foreach ($this->resources() as $resource) {
            $metadata = $this->decrypt($resource->metadata, $this->getMetadataKeyInfo());
            $names[] = $metadata['name'];
            $this->assertSame('cliente', $metadata['username']);
            $this->assertSame(['https://exemplo.com'], $metadata['uris']);
            $secrets = array_column($resource->secrets, 'data', 'user_id');
            $this->assertCount(2, $secrets);
            foreach (
                [
                    $this->ada->id => $this->getAdaNoPassphraseKeyInfo(),
                    $this->maki->id => $this->getUserKeyInfo(),
                ] as $userId => $key
            ) {
                $this->assertSame("senha de {$metadata['name']}", $this->decrypt($secrets[$userId], $key)['password']);
            }
        }
        $this->assertEqualsCanonicalizing(['Hospedagem', 'Instagram'], $names);
    }

    #[TestDox('FORM-26 as respostas fora dos Acessos entram em um único item de campos personalizados')]
    public function testAnswersItem(): void
    {
        $form = $this->publish([
            $this->block('access', 'Hospedagem'), $this->block('short_text', 'Empresa'), $this->block('number', 'Verba'),
        ]);
        $submission = $this->submission($form);

        $this->postJson('/forms/public/submit.json', $submission);

        $this->assertSuccess();
        $slugs = [];
        foreach ($this->resources() as $resource) {
            $type = $this->fetchTable('Passbolt/ResourceTypes.ResourceTypes')->get($resource->resource_type_id);
            $slugs[$type->slug] = $resource->metadata;
        }
        $this->assertCount(2, $this->resources());
        $this->assertSame($submission['items'][1]['metadata'], $slugs['v5-custom-fields']);
        $this->assertSame($submission['items'][0]['metadata'], $slugs['v5-default']);
    }

    #[TestDox('FORM-07 o servidor recusa um envio sem o item de um bloco obrigatório')]
    public function testMissingRequiredItem(): void
    {
        $required = ['required' => true];
        foreach ([['access', 'Hospedagem'], ['short_text', 'Empresa']] as $missing => [$type, $label]) {
            $form = $this->publish([
                $this->block('access', 'Hospedagem', $required), $this->block('short_text', 'Empresa', $required),
            ]);
            $submission = $this->submission($form);
            array_splice($submission['items'], $missing, 1);

            $this->postJson('/forms/public/submit.json', $submission);

            $this->assertResponseCode(400, $label);
            $this->assertSame([], $this->resources());
        }
    }

    /**
     * @param string $acoId Pasta ou item
     * @return array<string, int> Permissão por pessoa ou grupo
     */
    private function permissionsOf(string $acoId): array
    {
        return $this->fetchTable('Permissions')->find()->where(['aco_foreign_key' => $acoId])
            ->orderByAsc('aro_foreign_key')->all()->combine('aro_foreign_key', 'type')->toArray();
    }
}
