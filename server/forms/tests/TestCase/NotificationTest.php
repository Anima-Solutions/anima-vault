<?php
declare(strict_types=1);

namespace Anima\Forms\Test\TestCase;

use Anima\Forms\Test\FormsTestCase;
use App\Test\Lib\Model\EmailQueueTrait;
use PHPUnit\Framework\Attributes\TestDox;

class NotificationTest extends FormsTestCase
{
    use EmailQueueTrait;

    #[TestDox('FORM-33 um envio gera um único e-mail, para quem criou, com o nome do formulário e o link da pasta')]
    public function testOneEmail(): void
    {
        $form = $this->publish([
            $this->block('access', 'A'), $this->block('access', 'B'), $this->block('short_text', 'Empresa'),
        ], 'Site & loja');
        $submission = $this->submission($form);
        $this->fetchTable('EmailQueue.EmailQueue')->deleteAll([]);

        $this->postJson('/forms/public/submit.json', $submission);
        $this->assertSuccess();
        $this->postJson('/forms/public/submit.json', $submission); // repetição da mesma resposta não avisa de novo
        $this->assertSuccess();

        $emails = $this->fetchTable('EmailQueue.EmailQueue')->find()->all()->toList();
        $this->assertCount(1, $emails);
        $this->assertSame($this->ada->username, $emails[0]->email);
        $this->assertSame('Formulário respondido: Site & loja', $emails[0]->subject);
        $this->assertEmailInBatchContains(['Site & loja', "/app/folders/view/{$this->folder->id}"]);
    }

    #[TestDox('FORM-34 o e-mail não leva nenhuma resposta, nem criptografada')]
    public function testEmailWithoutAnswers(): void
    {
        $form = $this->publish([$this->block('access', 'Hospedagem'), $this->block('short_text', 'Empresa')]);
        $submission = $this->submission($form);

        $this->postJson('/forms/public/submit.json', $submission);

        $this->assertSuccess();
        $email = $this->fetchTable('EmailQueue.EmailQueue')->find()->all()->last();
        $this->assertSame(
            ['form_name' => 'Acessos do site', 'folder_id' => $this->folder->id],
            array_diff_key($email->template_vars['body'], ['fullBaseUrl' => 1]),
        );
        $all = json_encode($email) . $this->renderEmail();
        foreach (['PGP MESSAGE', 'senha de', 'Hospedagem', 'Empresa', 'exemplo.com', $form['token']] as $private) {
            $this->assertStringNotContainsString($private, $all);
        }
    }

    #[TestDox('FORM-33 um envio recusado não gera e-mail')]
    public function testNoEmailOnFailure(): void
    {
        $form = $this->publish([$this->block('access', 'A')]);
        $this->fetchTable('EmailQueue.EmailQueue')->deleteAll([]);

        $this->postJson('/forms/public/submit.json', $this->submission($form, ['items' => []]));

        $this->assertResponseCode(400);
        $this->assertSame(0, $this->fetchTable('EmailQueue.EmailQueue')->find()->count());
    }

    #[TestDox('FORM-33 se o e-mail não entra na fila, o envio continua gravado e o cliente vê sucesso')]
    public function testQueueFailure(): void
    {
        $form = $this->publish([$this->block('access', 'A')]);
        $submission = $this->submission($form);
        $this->fetchTable('EmailQueue.EmailQueue')->deleteAll([]);
        // Maior que a coluna da fila de e-mails: o banco recusa a gravação.
        $this->fetchTable('Users')->updateAll(
            ['username' => str_repeat('a', 180) . '@passbolt.com'],
            ['id' => $this->ada->id],
        );

        $this->postJson('/forms/public/submit.json', $submission);

        $this->assertSuccess();
        $this->assertSame(0, $this->fetchTable('EmailQueue.EmailQueue')->find()->count());
        $this->assertCount(1, $this->resources());
    }
}
