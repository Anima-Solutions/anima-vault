<?php
declare(strict_types=1);

namespace Anima\Forms\Test\TestCase;

use Anima\Forms\Test\FormsTestCase;
use App\Model\Entity\Permission;
use App\Test\Factory\GpgkeyFactory;
use App\Test\Factory\UserFactory;
use Cake\Log\Log;
use Passbolt\Metadata\Test\Factory\MetadataKeyFactory;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestDox;

class SubmissionIntegrityTest extends FormsTestCase
{
    /**
     * @return array
     */
    public static function readableAnswers(): array
    {
        $fake = "-----BEGIN PGP MESSAGE-----\n\n" . base64_encode('senha-legivel') . "\n=abcd\n-----END PGP MESSAGE-----\n";

        return [
            'texto puro no segredo' => ['secret', 'senha-legivel'],
            'texto puro nos metadados' => ['metadata', 'senha-legivel'],
            'texto dentro de uma armadura falsa' => ['secret', $fake],
            'lista no lugar da mensagem' => ['secret', ['senha-legivel']],
            'texto antes da mensagem' => ['secret', null],
        ];
    }

    #[DataProvider('readableAnswers')]
    #[TestDox('FORM-21 uma resposta que não é mensagem OpenPGP recusa o envio inteiro com 400, sem ir para o log')]
    public function testReadableAnswer(string $where, mixed $value): void
    {
        $form = $this->publish([$this->block('access', 'A'), $this->block('access', 'B')]);
        $submission = $this->submission($form);
        $value ??= "senha-legivel\n" . $submission['items'][1]['secrets'][0]['data'];
        if ($where === 'secret') {
            $submission['items'][1]['secrets'][0]['data'] = $value;
        } else {
            $submission['items'][1]['metadata'] = $value;
        }
        Log::setConfig('forms-test', ['className' => 'Array']);

        $this->postJson('/forms/public/submit.json', $submission);

        $logged = implode("\n", Log::engine('forms-test')->read());
        Log::drop('forms-test');
        $this->assertResponseCode(400);
        $this->assertSame([], $this->resources());
        $this->assertStringNotContainsString('senha-legivel', $logged);
        $this->assertStringNotContainsString('PGP MESSAGE', $logged);
        $this->assertStringNotContainsString(base64_encode('senha-legivel'), $logged);
        $this->assertResponseNotContains('senha-legivel');
    }

    /**
     * @return array
     */
    public static function foreignTargets(): array
    {
        return [
            'pasta' => ['folder_id'], 'formulário' => ['form_id'], 'autor' => ['created_by'], 'permissões' => ['permissions'],
        ];
    }

    #[DataProvider('foreignTargets')]
    #[TestDox('FORM-24 um envio que informa pasta, formulário ou permissões é recusado sem criar itens')]
    public function testForeignTarget(string $key): void
    {
        $other = $this->makeFolder('Outro cliente', [$this->ada]);
        $form = $this->publish([$this->block('access', 'A')]);

        $this->postJson('/forms/public/submit.json', $this->submission($form, [$key => $other->id]));
        $this->assertResponseCode(400);

        $submission = $this->submission($form);
        $submission['items'][0][$key] = $other->id;
        $this->postJson('/forms/public/submit.json', $submission);
        $this->assertResponseCode(400);

        $this->assertSame([], $this->resources());
    }

    #[TestDox('FORM-24 um segredo para quem não tem acesso à pasta, ou um bloco de outro formulário, é recusado')]
    public function testForeignRecipientAndBlock(): void
    {
        $stranger = UserFactory::make()->user()->active()->with('Gpgkeys', GpgkeyFactory::make()->withAdaKey())->persist();
        $form = $this->publish([$this->block('access', 'A')]);
        $other = $this->publish([$this->block('access', 'B')]);
        $content = $this->accessContent($form['blocks'][0]);
        foreach ([[$this->ada, $this->maki, $stranger], [$this->ada, $stranger], [$this->ada]] as $people) {
            $submission = $this->submission($form, ['items' => [$this->item($form['blocks'][0]['id'], $content, $people)]]);
            $this->postJson('/forms/public/submit.json', $submission);
            $this->assertResponseCode(409);
        }

        $items = [$this->item($other['blocks'][0]['id'], $content)];
        $this->postJson('/forms/public/submit.json', $this->submission($form, compact('items')));
        $this->assertResponseCode(400);
        $this->assertSame([], $this->resources());
    }

    #[TestDox('FORM-24 cada link grava só na pasta do seu formulário')]
    public function testEachLinkItsFolder(): void
    {
        $first = $this->publish([$this->block('access', 'A')]);
        $firstFolder = $this->folder;
        $this->folder = $this->makeFolder('Cliente Dois', [$this->ada, $this->maki]);
        $this->publish([$this->block('access', 'B')]);

        $this->postJson('/forms/public/submit.json', $this->submission($first));

        $this->assertSuccess();
        $relations = $this->fetchTable('Passbolt/Folders.FoldersRelations')->find()
            ->where(['foreign_model' => 'Resource'])->all()->extract('folder_parent_id')->toList();
        $this->assertSame([$firstFolder->id], array_values(array_unique($relations)));
    }

    #[TestDox('FORM-27 depois de um envio gravado, todo outro envio do mesmo link recebe 410')]
    public function testSecondSubmission(): void
    {
        $form = $this->publish([$this->block('access', 'A')]);
        $this->postJson('/forms/public/submit.json', $this->submission($form));
        $this->assertSuccess();
        $this->assertSame('submitted', $this->fetchTable('Anima/Forms.Forms')->get($form['id'])->state());

        $this->postJson('/forms/public/submit.json', $this->submission($form));

        $this->assertResponseCode(410);
        $this->assertCount(1, $this->resources());
    }

    #[TestDox('FORM-30 se um item falha, nenhum fica gravado e o link continua ativo')]
    public function testRollback(): void
    {
        $form = $this->publish([$this->block('access', 'A'), $this->block('access', 'B'), $this->block('access', 'C')]);
        $submission = $this->submission($form);
        // Mensagem válida, mas criptografada para a chave errada: o Passbolt só recusa ao gravar o terceiro item.
        $submission['items'][2]['secrets'][1]['data'] = $submission['items'][2]['secrets'][0]['data'];

        $this->postJson('/forms/public/submit.json', $submission);

        $this->assertResponseCode(400);
        foreach (['Resources', 'Secrets', 'Passbolt/SecretRevisions.SecretRevisions'] as $table) {
            $this->assertSame(0, $this->fetchTable($table)->find()->count(), $table);
        }
        $this->assertSame(0, $this->fetchTable('Permissions')->find()->where(['aco' => 'Resource'])->count());
        $this->assertSame('waiting', $this->fetchTable('Anima/Forms.Forms')->get($form['id'])->state());

        $this->postJson('/forms/public/submit.json', $this->submission($form));
        $this->assertSuccess();
        $this->assertCount(3, $this->resources());
    }

    #[TestDox('FORM-31 se as pessoas da pasta mudaram, o envio recebe 409 com a lista atual e nada é gravado')]
    public function testRecipientsChanged(): void
    {
        $form = $this->publish([$this->block('access', 'A')]);
        $submission = $this->submission($form);
        $this->fetchTable('Permissions')->deleteAll(['aro_foreign_key' => $this->team->id]);

        $this->postJson('/forms/public/submit.json', $submission);

        $this->assertResponseCode(409);
        $this->assertSame([$this->ada->id], array_column($this->_responseJsonBody->recipients, 'user_id'));
        $this->assertSame([], $this->resources());

        $item = $this->item($form['blocks'][0]['id'], $this->accessContent($form['blocks'][0]), [$this->ada]);
        $this->postJson('/forms/public/submit.json', $this->submission($form, ['items' => [$item]]));
        $this->assertSuccess();
    }

    #[TestDox('FORM-31 se a chave de metadados foi trocada, o envio recebe 409 com a chave atual')]
    public function testMetadataKeyRotated(): void
    {
        $form = $this->publish([$this->block('access', 'A')]);
        $submission = $this->submission($form);
        $this->fetchTable('Passbolt/Metadata.MetadataKeys')
            ->updateAll(['expired' => $this->at('-1 minute')], ['id' => $this->metadataKey->id]);
        $current = MetadataKeyFactory::make()->withCreatorAndModifier($this->ada)->withServerPrivateKey()->persist();

        $this->postJson('/forms/public/submit.json', $submission);

        $this->assertResponseCode(409);
        $this->assertSame($current->id, $this->_responseJsonBody->metadata_key->id);
        $this->assertSame([], $this->resources());
    }

    /**
     * @return array
     */
    public static function lostAuthor(): array
    {
        return array_map(fn ($case) => [$case], ['desativado', 'excluído', 'sem edição na pasta', 'pasta excluída']);
    }

    #[DataProvider('lostAuthor')]
    #[TestDox('FORM-32 autor $case: abertura e envio recebem 410')]
    public function testLostAuthor(string $case): void
    {
        $this->allow($this->folder, $this->team, Permission::OWNER);
        $form = $this->publish([$this->block('access', 'A')]);
        $submission = $this->submission($form);
        $users = $this->fetchTable('Users');
        match ($case) {
            'desativado' => $users->updateAll(['disabled' => $this->at('-1 minute')], ['id' => $this->ada->id]),
            'excluído' => $users->updateAll(['deleted' => true], ['id' => $this->ada->id]),
            'sem edição na pasta' => $this->allow($this->folder, $this->ada, Permission::READ),
            'pasta excluída' => $this->fetchTable('Passbolt/Folders.Folders')->deleteAll(['id' => $this->folder->id]),
        };

        foreach (['open' => ['token' => $form['token']], 'submit' => $submission] as $action => $body) {
            $this->postJson("/forms/public/$action.json", $body);
            $this->assertResponseCode(410, $action);
        }
        $this->assertSame([], $this->resources());
    }

    #[TestDox('FORM-27 um token inexistente ou malformado recebe 410')]
    public function testUnknownToken(): void
    {
        foreach ([null, '', 'x', str_repeat('A', 43), ['a']] as $token) {
            $this->postJson('/forms/public/open.json', compact('token'));
            $this->assertResponseCode(410);
        }
    }

    #[TestDox('FORM-28 link vencido ou revogado: abertura e envio recebem 410, sem dizer o motivo')]
    public function testClosedLink(): void
    {
        foreach (['expires' => $this->at('-1 second'), 'revoked' => $this->at('now')] as $field => $value) {
            $form = $this->publish([$this->block('access', 'A')]);
            $submission = $this->submission($form);
            $this->alterForm($form['id'], [$field => $value]);
            foreach (['open' => ['token' => $form['token']], 'submit' => $submission] as $action => $body) {
                $this->postJson("/forms/public/$action.json", $body);
                $this->assertResponseCode(410, "$field $action");
                $this->assertEquals((object)['reason' => 'unavailable'], $this->_responseJsonBody);
            }
        }
        $this->assertSame([], $this->resources());
    }

    #[TestDox('FORM-40 repetir um envio já gravado responde sucesso sem criar itens repetidos')]
    public function testRepeatedSubmission(): void
    {
        $form = $this->publish([$this->block('access', 'A'), $this->block('short_text', 'Empresa')]);
        $submission = $this->submission($form);
        $this->postJson('/forms/public/submit.json', $submission);
        $this->assertSuccess();
        $before = $this->resources();

        // Mesmo com o prazo encerrado entre as duas tentativas.
        $this->alterForm($form['id'], ['expires' => $this->at('-1 second')]);
        $this->postJson('/forms/public/submit.json', $submission);

        $this->assertSuccess();
        $this->assertNull($this->_responseJsonBody);
        $this->assertEquals($before, $this->resources());
    }

    #[TestDox('FORM-41 abrir um link já respondido devolve só o motivo')]
    public function testOpenSubmitted(): void
    {
        $form = $this->publish([$this->block('access', 'A')]);
        $this->postJson('/forms/public/submit.json', $this->submission($form));
        $this->assertSuccess();

        $this->postJson('/forms/public/open.json', ['token' => $form['token']]);

        $this->assertResponseCode(410);
        $this->assertEquals((object)['reason' => 'submitted'], $this->_responseJsonBody);
    }
}
