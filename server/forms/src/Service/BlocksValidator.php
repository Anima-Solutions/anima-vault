<?php
declare(strict_types=1);

namespace Anima\Forms\Service;

use Cake\Http\Exception\BadRequestException;
use Cake\Validation\Validation;

/**
 * Confere e normaliza a lista de blocos de um formulário.
 */
class BlocksValidator
{
    public const ACCESS = 'access';
    public const TYPES = [self::ACCESS];

    /**
     * @param mixed $blocks Lista recebida
     * @return array Lista só com os campos conhecidos
     */
    public function validate(mixed $blocks): array
    {
        if (!is_array($blocks) || !array_is_list($blocks)) {
            throw new BadRequestException('A lista de blocos é inválida.');
        }
        $ids = [];
        $clean = [];
        foreach ($blocks as $block) {
            $id = $block['id'] ?? null;
            if (!is_string($id) || !Validation::uuid($id) || isset($ids[$id])) {
                throw new BadRequestException('Um bloco tem identificador inválido ou repetido.');
            }
            $ids[$id] = true;
            if (!in_array($block['type'] ?? null, self::TYPES, true)) {
                throw new BadRequestException('Um bloco tem tipo desconhecido.');
            }
            $clean[] = [
                'id' => $id,
                'type' => $block['type'],
                'label' => $this->text($block['label'] ?? '', 255),
                'help' => $this->text($block['help'] ?? '', 1000),
                'required' => ($block['required'] ?? false) === true,
            ];
        }

        return $clean;
    }

    /**
     * @param mixed $value Texto recebido
     * @param int $max Tamanho máximo
     * @return string
     */
    private function text(mixed $value, int $max): string
    {
        if (!is_string($value) || mb_strlen($value) > $max) {
            throw new BadRequestException("Um texto de bloco passa de $max caracteres ou é inválido.");
        }

        return trim($value);
    }
}
