<?php
declare(strict_types=1);

namespace Anima\Forms\Exception;

use Cake\Http\Exception\GoneException;

/**
 * O link não aceita mais envios. O motivo diz ao cliente se já foi respondido ou se não está disponível.
 */
class FormUnavailableException extends GoneException
{
    public const SUBMITTED = 'submitted';
    public const UNAVAILABLE = 'unavailable';

    /**
     * @param string $reason Uma das constantes acima
     */
    public function __construct(public readonly string $reason = self::UNAVAILABLE)
    {
        parent::__construct('O link não está mais disponível.');
    }
}
