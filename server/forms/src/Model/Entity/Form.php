<?php
declare(strict_types=1);

namespace Anima\Forms\Model\Entity;

use Cake\ORM\Entity;

/**
 * @property string $id
 * @property string $folder_id
 * @property string $created_by
 * @property string $name
 * @property array $blocks
 * @property string|null $token
 * @property \Cake\I18n\DateTime|null $expires
 * @property \Cake\I18n\DateTime|null $submitted
 * @property string|null $submission_id
 * @property \Cake\I18n\DateTime|null $revoked
 * @property \Cake\I18n\DateTime $created
 */
class Form extends Entity
{
    public const DRAFT = 'draft';
    public const WAITING = 'waiting';
    public const SUBMITTED = 'submitted';
    public const EXPIRED = 'expired';
    public const REVOKED = 'revoked';

    /**
     * @return string
     */
    public function state(): string
    {
        return match (true) {
            $this->submitted !== null => self::SUBMITTED,
            $this->revoked !== null => self::REVOKED,
            $this->token === null => self::DRAFT,
            $this->expires === null || $this->expires->isPast() => self::EXPIRED,
            default => self::WAITING,
        };
    }
}
