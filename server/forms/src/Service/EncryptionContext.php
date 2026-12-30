<?php
declare(strict_types=1);

namespace Anima\Forms\Service;

use App\Service\Permissions\PermissionsGetUsersIdsHavingAccessToService;
use Cake\Datasource\Exception\RecordNotFoundException;
use Cake\Http\Exception\ServiceUnavailableException;
use Cake\ORM\Locator\LocatorAwareTrait;
use OpenPGP;
use Passbolt\Metadata\Service\MetadataTypesSettingsGetService;
use Passbolt\ResourceTypes\Model\Entity\ResourceType;

/**
 * O que o navegador do cliente precisa para criptografar: para quem, com qual chave de metadados e em quais tipos.
 */
class EncryptionContext
{
    use LocatorAwareTrait;

    // Pacotes OpenPGP mantidos: chave primária, subchaves e as assinaturas das subchaves.
    private const SIGNATURE = 2;
    private const PUBLIC_KEY = 6;
    private const PUBLIC_SUBKEY = 14;

    /**
     * @param string $folderId Pasta do formulário
     * @param array $blocks Blocos do formulário
     * @return array{recipients: array, metadata_key: array, resource_types: array}
     */
    public function forForm(string $folderId, array $blocks): array
    {
        $userIds = (new PermissionsGetUsersIdsHavingAccessToService())->getUsersIdsHavingAccessTo($folderId);
        $keys = $this->fetchTable('Gpgkeys')->find()
            ->select(['user_id', 'armored_key'])
            ->where(['user_id IN' => $userIds, 'deleted' => false])
            ->orderByAsc('created')
            ->all()->combine('user_id', 'armored_key')->toArray();
        if (count($keys) !== count($userIds)) {
            throw new ServiceUnavailableException('Uma pessoa da pasta está sem chave pública.');
        }
        $recipients = [];
        foreach ($keys as $userId => $key) {
            $recipients[] = ['user_id' => $userId, 'armored_key' => $this->withoutIdentity($key)];
        }

        return ['recipients' => $recipients] + $this->assertReady($blocks);
    }

    /**
     * @param array $blocks Blocos do formulário
     * @return array{metadata_key: array, resource_types: array}
     */
    public function assertReady(array $blocks): array
    {
        if (!MetadataTypesSettingsGetService::getSettings()->isV5ResourceCreationAllowed()) {
            throw new ServiceUnavailableException('Os metadados criptografados estão desligados no Vault.');
        }
        try {
            /** @var \Passbolt\Metadata\Model\Table\MetadataKeysTable $metadataKeys */
            $metadataKeys = $this->fetchTable('Passbolt/Metadata.MetadataKeys');
            $key = $metadataKeys->getLatestActiveKey();
        } catch (RecordNotFoundException) {
            throw new ServiceUnavailableException('O Vault não tem uma chave de metadados ativa.');
        }

        return [
            'metadata_key' => ['id' => $key['id'], 'armored_key' => $this->withoutIdentity($key['armored_key'])],
            'resource_types' => $this->resourceTypes($blocks),
        ];
    }

    /**
     * @param array $blocks Blocos do formulário
     * @return array<string, string> Id do tipo de item por uso
     */
    private function resourceTypes(array $blocks): array
    {
        $needed = [];
        foreach ($blocks as $block) {
            if ($block['type'] === BlocksValidator::ACCESS) {
                $needed['access'] = ResourceType::SLUG_V5_DEFAULT;
            } elseif (BlocksValidator::isAnswer($block)) {
                $needed['answers'] = ResourceType::SLUG_V5_CUSTOM_FIELD_STANDALONE;
            }
        }
        $types = [];
        foreach ($needed as $use => $slug) {
            $type = $this->fetchTable('Passbolt/ResourceTypes.ResourceTypes')->find()
                ->select(['id'])->where(['slug' => $slug, 'deleted IS' => null])->first();
            if ($type === null) {
                throw new ServiceUnavailableException("O tipo de conteúdo $slug está desativado no Vault.");
            }
            $types[$use] = $type['id'];
        }

        return $types;
    }

    /**
     * Tira nome e e-mail (pacotes User ID e suas assinaturas) de uma chave pública.
     *
     * @param string $armored Chave pública
     * @return string
     */
    private function withoutIdentity(string $armored): string
    {
        $bytes = OpenPGP::unarmor($armored, 'PGP PUBLIC KEY BLOCK');
        $kept = '';
        $inSubkey = false;
        for ($at = 0, $end = strlen($bytes); $at < $end; $at += $size) {
            [$tag, $size] = $this->packet($bytes, $at);
            $inSubkey = $tag === self::PUBLIC_SUBKEY || ($inSubkey && $tag === self::SIGNATURE);
            if ($tag === self::PUBLIC_KEY || $inSubkey) {
                $kept .= substr($bytes, $at, $size);
            }
        }

        return OpenPGP::enarmor($kept, 'PGP PUBLIC KEY BLOCK');
    }

    /**
     * Tipo e tamanho total do pacote que começa em $at (RFC 4880, 4.2).
     *
     * @param string $bytes Chave
     * @param int $at Posição
     * @return array{int, int}
     */
    private function packet(string $bytes, int $at): array
    {
        $byte = fn (int $i): int => ord($bytes[$at + $i] ?? throw new ServiceUnavailableException('Chave inválida.'));
        $header = $byte(0);
        if ($header & 0x40) {
            $first = $byte(1);
            [$head, $length] = match (true) {
                $first < 192 => [2, $first],
                $first < 224 => [3, (($first - 192) << 8) + $byte(2) + 192],
                $first === 255 => [6, unpack('N', substr($bytes, $at + 2, 4))[1]],
                default => throw new ServiceUnavailableException('Chave inválida.'),
            };

            return [$header & 0x3f, $head + $length];
        }
        [$head, $length] = match ($header & 3) {
            0 => [2, $byte(1)],
            1 => [3, unpack('n', substr($bytes, $at + 1, 2))[1]],
            2 => [5, unpack('N', substr($bytes, $at + 1, 4))[1]],
            default => throw new ServiceUnavailableException('Chave inválida.'),
        };

        return [($header >> 2) & 0x0f, $head + $length];
    }
}
