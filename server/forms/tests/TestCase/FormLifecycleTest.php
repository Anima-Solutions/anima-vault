<?php
declare(strict_types=1);

namespace Anima\Forms\Test\TestCase;

use Anima\Forms\Test\FormsTestCase;
use App\Model\Entity\Permission;
use PHPUnit\Framework\Attributes\TestDox;

class FormLifecycleTest extends FormsTestCase
{
    #[TestDox('FORM-01 quem pode editar a pasta cria um rascunho ligado a ela')]
    public function testCreateDraft(): void
    {
        $this->allow($this->folder, $this->ada, Permission::UPDATE);
        $this->logInAs($this->ada);
        $blocks = [$this->block('access', 'Hospedagem', ['help' => 'Painel do provedor', 'required' => true])];

        $this->postJson('/forms.json', ['folder_id' => $this->folder->id, 'name' => 'Site', 'blocks' => $blocks]);

        $this->assertSuccess();
        $form = $this->fetchTable('Anima/Forms.Forms')->find()->firstOrFail();
        $this->assertSame($this->folder->id, $form->folder_id);
        $this->assertSame($this->ada->id, $form->created_by);
        $this->assertSame('Site', $form->name);
        $this->assertEquals($blocks, $form->blocks);
        $this->assertSame('draft', $form->state());
        $this->assertSame('draft', $this->_responseJsonBody->state);
        $this->assertNull($this->_responseJsonBody->link);
    }

    #[TestDox('FORM-10 o link gerado tem token aleatório de 256 bits e não se repete')]
    public function testLinkToken(): void
    {
        $tokens = [
            $this->publish([$this->block('access', 'A')])['token'],
            $this->publish([$this->block('access', 'A')])['token'],
        ];

        foreach ($tokens as $token) {
            $this->assertSame(32, strlen(base64_decode(strtr($token, '-_', '+/'), true)));
        }
        $this->assertNotSame($tokens[0], $tokens[1]);
    }

    #[TestDox('FORM-11 o link vale 14 dias a partir da geração')]
    public function testLinkExpiry(): void
    {
        $before = $this->at('+14 days')->subSeconds(1);
        $form = $this->publish([$this->block('access', 'A')]);
        $after = $this->at('+14 days')->addSeconds(1);

        $expires = $this->fetchTable('Anima/Forms.Forms')->get($form['id'])->expires;
        $this->assertTrue($expires->between($before, $after), (string)$expires);

        $this->alterForm($form['id'], ['expires' => $this->at('+1 minute')]);
        $this->postJson('/forms/public/open.json', ['token' => $form['token']]);
        $this->assertSuccess();
    }

    #[TestDox('FORM-13 com o link ativo, mudar blocos, nome ou gerar outro link é recusado')]
    public function testLockedForm(): void
    {
        $form = $this->publish([$this->block('access', 'A')], 'Original');
        $before = $this->fetchTable('Anima/Forms.Forms')->get($form['id'])->toArray();
        $this->logInAs($this->ada);

        $this->putJson("/forms/{$form['id']}.json", ['name' => 'Outro', 'blocks' => [$this->block('access', 'B')]]);
        $this->assertResponseCode(409);
        $this->postJson("/forms/{$form['id']}/link.json");
        $this->assertResponseCode(409);

        $this->assertEquals($before, $this->fetchTable('Anima/Forms.Forms')->get($form['id'])->toArray());
    }

    #[TestDox('FORM-37 revogar invalida o link na hora e mostra o estado revogado')]
    public function testRevoke(): void
    {
        $form = $this->publish([$this->block('access', 'A')]);
        $submission = $this->submission($form);
        $this->logInAs($this->ada);

        $this->postJson("/forms/{$form['id']}/revoke.json");

        $this->assertSuccess();
        $this->assertSame('revoked', $this->_responseJsonBody->state);
        $this->assertNull($this->_responseJsonBody->link);
        $this->logOut();
        $this->postJson('/forms/public/submit.json', $submission);
        $this->assertResponseCode(410);
        $this->assertSame([], $this->resources());
    }

    #[TestDox('FORM-37 só um link ativo pode ser revogado')]
    public function testRevokeOnlyWaiting(): void
    {
        $form = $this->publish([$this->block('access', 'A')]);
        $this->postJson('/forms/public/submit.json', $this->submission($form));
        $this->assertSuccess();
        $this->logInAs($this->ada);

        $this->postJson("/forms/{$form['id']}/revoke.json");

        $this->assertResponseCode(409);
        $this->assertSame('submitted', $this->fetchTable('Anima/Forms.Forms')->get($form['id'])->state());
    }

    #[TestDox('FORM-02 sem edição na pasta, criar um formulário recebe 403')]
    public function testCreateForbidden(): void
    {
        $body = fn (string $folderId) => ['folder_id' => $folderId, 'name' => 'Site', 'blocks' => []];
        $this->logInAs($this->maki); // só leitura
        $this->postJson('/forms.json', $body($this->folder->id));
        $this->assertResponseCode(403);

        $this->logInAs($this->ada);
        $this->postJson('/forms.json', $body($this->makeFolder('De outra pessoa', [$this->maki])->id));
        $this->assertResponseCode(403);
        $this->postJson('/forms.json', $body('6f1d3b1c-9a55-4f0c-8f0e-2f5f5b1f0c11'));
        $this->assertResponseCode(403);

        $this->assertSame(0, $this->fetchTable('Anima/Forms.Forms')->find()->count());
    }

    #[TestDox('FORM-02 sem edição na pasta, ver, mudar, gerar link e revogar recebem 403')]
    public function testOtherActionsForbidden(): void
    {
        $id = $this->publish([$this->block('access', 'A')])['id'];
        $this->logInAs($this->maki);

        $this->configRequest(['headers' => ['Accept' => 'application/json']]);
        $this->get("/forms/$id.json");
        $this->assertResponseCode(403);
        $this->putJson("/forms/$id.json", ['name' => 'Outro', 'blocks' => []]);
        $this->assertResponseCode(403);
        foreach (['link', 'revoke'] as $action) {
            $this->postJson("/forms/$id/$action.json");
            $this->assertResponseCode(403);
        }
        $mine = $this->makeFolder('De Maki', [$this->maki]);
        $this->postJson("/forms/$id/duplicate.json", ['folder_id' => $mine->id]);
        $this->assertResponseCode(403);
        $this->assertSame(1, $this->fetchTable('Anima/Forms.Forms')->find()->count());
        $this->assertSame('waiting', $this->fetchTable('Anima/Forms.Forms')->get($id)->state());
    }

    #[TestDox('FORM-03 sem sessão, a área de Forms leva ao login e as rotas da equipe não respondem dados')]
    public function testNoSession(): void
    {
        $id = $this->publish([$this->block('access', 'Segredo do cliente')], 'Nome reservado')['id'];

        $this->get('/forms');
        $this->assertRedirectContains('/auth/login?redirect=%2Fforms');
        foreach (['/forms/list.json', '/forms/folders.json', "/forms/$id.json"] as $url) {
            $this->configRequest(['headers' => ['Accept' => 'application/json']]);
            $this->get($url);
            $this->assertResponseCode(401);
            $this->assertResponseNotContains('Nome reservado');
            $this->assertResponseNotContains('Cliente Um');
        }
    }

    #[TestDox('FORM-06 mudar, reordenar e remover blocos fica salvo ao reabrir')]
    public function testUpdateDraft(): void
    {
        $this->logInAs($this->ada);
        [$a, $b, $c] = [$this->block('access', 'A'), $this->block('url', 'B'), $this->block('choice', 'C', ['options' => ['1', '2']])];
        $this->postJson('/forms.json', ['folder_id' => $this->folder->id, 'name' => 'Site', 'blocks' => [$a, $b, $c]]);
        $id = $this->_responseJsonBody->id;
        $changed = [['label' => 'C mudado', 'options' => ['3', '4']] + $c, ['required' => true] + $a];

        $this->putJson("/forms/$id.json", ['name' => 'Site novo', 'blocks' => $changed]);
        $this->assertSuccess();
        $this->getJson("/forms/$id.json");

        $this->assertSuccess();
        $this->assertSame('Site novo', $this->_responseJsonBody->name);
        $this->assertEquals($changed, json_decode(json_encode($this->_responseJsonBody->blocks), true));
        $this->assertSame($this->folder->id, $this->_responseJsonBody->folder_id);
    }

    #[TestDox('FORM-08 gerar o link de um formulário incompleto é recusado com o motivo')]
    public function testIncompleteForm(): void
    {
        $access = fn (int $n) => array_map(fn ($i) => $this->block('access', "Acesso $i"), range(1, $n));
        $cases = [
            ['', $access(1), 'Dê um nome'],
            ['   ', $access(1), 'Dê um nome'],
            ['Site', [], 'ao menos um bloco de resposta'],
            ['Site', [$this->block('heading', 'Só um título')], 'ao menos um bloco de resposta'],
            ['Site', $access(51), 'no máximo 50 blocos'],
            ['Site', [$this->block('access', ' ')], 'texto de todos os blocos'],
            ['Site', [$this->block('choice', 'Plano', ['options' => ['A']])], 'duas ou mais opções'],
            ['Site', [$this->block('choice', 'Plano', ['options' => ['A', 'A']])], 'duas ou mais opções'],
        ];
        $this->logInAs($this->ada);
        foreach ($cases as [$name, $blocks, $reason]) {
            $this->postJson('/forms.json', ['folder_id' => $this->folder->id] + compact('name', 'blocks'));
            $this->assertSuccess();
            $id = $this->_responseJsonBody->id;
            $this->postJson("/forms/$id/link.json");
            $this->assertResponseCode(400);
            $this->assertStringContainsString($reason, $this->_responseJsonHeader->message);
            $this->assertSame('draft', $this->fetchTable('Anima/Forms.Forms')->get($id)->state());
        }

        $this->publish($access(50));
    }

    #[TestDox('FORM-35 a lista traz só os formulários das pastas que a pessoa edita, com pasta, data e estado')]
    public function testList(): void
    {
        $blocks = [$this->block('access', 'A')];
        $states = [
            'waiting' => [],
            'expired' => ['expires' => $this->at('-1 second')],
            'revoked' => ['revoked' => $this->at('now')],
            'submitted' => ['submitted' => $this->at('now'), 'expires' => $this->at('-1 day')],
            'draft' => ['token' => null, 'expires' => null],
        ];
        $i = 0;
        foreach ($states as $state => $fields) {
            $id = $this->publish($blocks, "Form $state")['id'];
            $this->alterForm($id, $fields + ['created' => $this->at('-' . ++$i . ' hours')]);
        }
        $this->logInAs($this->ada);

        $this->getJson('/forms/list.json');

        $this->assertSuccess();
        $forms = array_map(fn ($form) => (array)$form, $this->_responseJsonBody);
        $this->assertSame(array_keys($states), array_column($forms, 'state'));
        $this->assertSame(array_map(fn ($state) => "Form $state", array_keys($states)), array_column($forms, 'name'));
        $this->assertSame(['Cliente Um'], array_values(array_unique(array_column($forms, 'folder'))));
        $this->assertStringStartsWith($this->at('-1 hours')->format('Y-m-d\TH'), $forms[0]['created']);
        $this->assertArrayNotHasKey('token', $forms[0]);

        $this->logInAs($this->maki); // só leitura na pasta
        $this->getJson('/forms/list.json');
        $this->assertSame([], $this->_responseJsonBody);
    }

    #[TestDox('FORM-35 pastas dentro de outras aparecem com o caminho completo')]
    public function testFolderPath(): void
    {
        $child = $this->makeFolder('Site', [$this->ada]);
        $this->fetchTable('Passbolt/Folders.FoldersRelations')
            ->updateAll(['folder_parent_id' => $this->folder->id], ['foreign_id' => $child->id]);
        $this->logInAs($this->ada);

        $this->getJson('/forms/folders.json');

        $this->assertSame(['Cliente Um', 'Cliente Um / Site'], array_column($this->_responseJsonBody, 'path'));
    }

    #[TestDox('FORM-42 duplicar cria somente um rascunho na pasta escolhida, com o mesmo nome e blocos e sem link')]
    public function testDuplicate(): void
    {
        $form = $this->publish([$this->block('access', 'A'), $this->block('url', 'B')], 'Site');
        $this->postJson('/forms/public/submit.json', $this->submission($form));
        $this->assertSuccess();
        $forms = $this->fetchTable('Anima/Forms.Forms');
        $before = $forms->get($form['id'])->toArray();
        $target = $this->makeFolder('Cliente Dois', [$this->ada]);
        $this->logInAs($this->ada);

        $this->postJson("/forms/{$form['id']}/duplicate.json", ['folder_id' => $target->id]);

        $this->assertSuccess();
        $copy = $forms->get($this->_responseJsonBody->id);
        $this->assertSame(2, $forms->find()->count());
        $this->assertSame([$target->id, 'Site', 'draft'], [$copy->folder_id, $copy->name, $copy->state()]);
        $this->assertEquals($before['blocks'], $copy->blocks);
        foreach (['token', 'expires', 'submitted', 'submission_id', 'revoked'] as $field) {
            $this->assertNull($copy->get($field), $field);
        }
        $this->assertEquals($before, $forms->get($form['id'])->toArray());

        $this->postJson("/forms/{$form['id']}/duplicate.json", [
            'folder_id' => $this->makeFolder('De outra pessoa', [$this->maki])->id,
        ]);
        $this->assertResponseCode(403);
        $this->assertSame(2, $forms->find()->count());
    }
}
