<?php
declare(strict_types=1);

namespace Anima\Forms\Exception;

use Cake\Http\Exception\ConflictException;

/**
 * As pessoas da pasta ou a chave de metadados mudaram: a página precisa criptografar de novo.
 */
class StaleRecipientsException extends ConflictException
{
    /**
     * @param array $context Contexto atual de criptografia
     */
    public function __construct(public readonly array $context)
    {
        parent::__construct('Os destinatários do formulário mudaram.');
    }
}
