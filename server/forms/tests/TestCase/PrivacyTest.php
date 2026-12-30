<?php
declare(strict_types=1);

namespace Anima\Forms\Test\TestCase;

use Anima\Forms\Test\FormsTestCase;
use OpenPGP;
use OpenPGP_Message;
use OpenPGP_UserIDPacket;
use PHPUnit\Framework\Attributes\TestDox;

class PrivacyTest extends FormsTestCase
{
    #[TestDox('FORM-16 a página do cliente recebe só perguntas, chaves e identificadores, sem pasta nem pessoas')]
    public function testOpenResponse(): void
    {
        $form = $this->publish([$this->block('access', 'Hospedagem'), $this->block('url', 'Site')]);

        $this->postJson('/forms/public/open.json', ['token' => $form['token']]);

        $this->assertSuccess();
        $body = json_decode(json_encode($this->_responseJsonBody), true);
        $this->assertEqualsCanonicalizing(
            ['name', 'blocks', 'now', 'recipients', 'metadata_key', 'resource_types'],
            array_keys($body),
        );
        $this->assertEqualsCanonicalizing(['access', 'answers'], array_keys($body['resource_types']));
        $this->assertEqualsCanonicalizing(['id', 'armored_key'], array_keys($body['metadata_key']));
        $this->assertCount(2, $body['recipients']);
        $keys = [$body['metadata_key']['armored_key']];
        foreach ($body['recipients'] as $recipient) {
            $this->assertEqualsCanonicalizing(['user_id', 'armored_key'], array_keys($recipient));
            $keys[] = $recipient['armored_key'];
        }
        $received = (string)$this->_response->getBody();
        foreach ($keys as $key) {
            $bytes = OpenPGP::unarmor($key, 'PGP PUBLIC KEY BLOCK');
            $received .= $bytes;
            foreach (OpenPGP_Message::parse($bytes)->packets as $packet) {
                $this->assertNotInstanceOf(OpenPGP_UserIDPacket::class, $packet);
            }
        }
        $people = $this->fetchTable('Users')->find()->contain('Profiles')->all();
        $private = ['Cliente Um', $this->folder->id, $this->team->name, '@passbolt.com'];
        foreach ($people as $person) {
            array_push($private, $person->username, $person->profile->first_name, $person->profile->last_name);
        }
        foreach (array_filter($private) as $text) {
            $this->assertStringNotContainsString($text, $received);
        }
    }

    #[TestDox('FORM-16 as mesmas informações, e nada além, voltam quando as pessoas da pasta mudam')]
    public function testStaleResponse(): void
    {
        $form = $this->publish([$this->block('access', 'A')]);
        $submission = $this->submission($form);
        $this->fetchTable('Permissions')->deleteAll(['aro_foreign_key' => $this->team->id]);

        $this->postJson('/forms/public/submit.json', $submission);

        $this->assertResponseCode(409);
        $this->assertEqualsCanonicalizing(
            ['recipients', 'metadata_key', 'resource_types'],
            array_keys((array)$this->_responseJsonBody),
        );
    }

    #[TestDox('FORM-39 gerar, revogar e responder ficam registrados com data, formulário e autor, sem token nem respostas')]
    public function testEventRecord(): void
    {
        $start = $this->at('-1 second');
        $answered = $this->publish([$this->block('access', 'A')]);
        $submission = $this->submission($answered);
        $this->postJson('/forms/public/submit.json', $submission);
        $this->assertSuccess();
        $revoked = $this->publish([$this->block('access', 'A')]);
        $this->logInAs($this->ada);
        $this->postJson("/forms/{$revoked['id']}/revoke.json");
        $this->assertSuccess();

        $logs = $this->fetchTable('Passbolt/Log.ActionLogs')->find()->contain('Actions')->all()->toList();
        $events = [];
        foreach ($logs as $log) {
            if (str_starts_with($log->context, 'anima_forms:')) {
                $events[] = "{$log->action->name} {$log->context}";
                $this->assertSame([$this->ada->id, 1], [$log->user_id, $log->status]);
                $this->assertTrue($log->created->greaterThanOrEquals($start));
            }
        }
        $this->assertEqualsCanonicalizing([
            "Forms.linkGenerated anima_forms:{$answered['id']}",
            "Forms.submitted anima_forms:{$answered['id']}",
            "Forms.linkGenerated anima_forms:{$revoked['id']}",
            "Forms.linkRevoked anima_forms:{$revoked['id']}",
        ], $events);
        $all = json_encode($logs);
        foreach ([$answered['token'], $revoked['token'], 'PGP MESSAGE', 'senha de A'] as $private) {
            $this->assertStringNotContainsString($private, $all);
        }
    }
}
