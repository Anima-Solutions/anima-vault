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
}
