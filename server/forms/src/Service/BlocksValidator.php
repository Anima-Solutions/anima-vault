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
    public const CHOICE = 'choice';
    public const HEADING = 'heading';
    // Os tipos restantes viram campos do item de respostas (FORM-26).
    public const TYPES = [
        self::ACCESS, 'short_text', 'long_text', 'password', 'url', 'number', 'yes_no', self::CHOICE, self::HEADING,
    ];
    private const MAX_OPTIONS = 20;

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
            $entry = [
                'id' => $id,
                'type' => $block['type'],
                'label' => $this->text($block['label'] ?? '', 255),
                'help' => $this->text($block['help'] ?? '', 1000),
                'required' => $block['type'] !== self::HEADING && ($block['required'] ?? false) === true,
            ];
            if ($block['type'] === self::CHOICE) {
                $entry['options'] = $this->options($block['options'] ?? []);
            }
            $clean[] = $entry;
        }

        return $clean;
    }

    /**
     * @param array $block Bloco conferido
     * @return bool Se a resposta vai para o item de respostas, e não para um item próprio
     */
    public static function isAnswer(array $block): bool
    {
        return !in_array($block['type'], [self::ACCESS, self::HEADING], true);
    }

    /**
     * @param mixed $options Opções recebidas
     * @return array<string>
     */
    private function options(mixed $options): array
    {
        if (!is_array($options) || !array_is_list($options) || count($options) > self::MAX_OPTIONS) {
            throw new BadRequestException('Uma pergunta aceita no máximo ' . self::MAX_OPTIONS . ' opções.');
        }

        return array_map(fn (mixed $option): string => $this->text($option, 255), $options);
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
