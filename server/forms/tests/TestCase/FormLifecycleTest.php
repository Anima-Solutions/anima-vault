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
}
