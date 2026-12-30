<?php
declare(strict_types=1);

namespace Anima\Forms\Service;

use Anima\Forms\Model\Entity\Form;
use App\Utility\UserAccessControl;
use App\Utility\UserAction;

/**
 * Registra o que aconteceu com um formulário no histórico de ações do Passbolt, que grava data e resultado.
 * Token e respostas nunca entram.
 */
class EventRecord
{
    public const LINK_GENERATED = 'Forms.linkGenerated';
    public const LINK_REVOKED = 'Forms.linkRevoked';
    public const SUBMITTED = 'Forms.submitted';

    /**
     * O Passbolt grava o registro ao responder a requisição, com o resultado dela.
     *
     * @param \App\Utility\UserAccessControl $uac Em nome de quem
     * @param string $event Uma das constantes acima
     * @param \Anima\Forms\Model\Entity\Form $form Formulário
     * @return void
     */
    public static function write(UserAccessControl $uac, string $event, Form $form): void
    {
        UserAction::getInstance($uac, $event, "anima_forms:$form->id");
    }
}
