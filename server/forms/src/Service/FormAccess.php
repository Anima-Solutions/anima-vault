<?php
declare(strict_types=1);

namespace Anima\Forms\Service;

use App\Model\Entity\Permission;
use App\Model\Entity\User;
use App\Model\Table\PermissionsTable;
use App\Service\Permissions\UserHasPermissionService;
use Cake\ORM\Locator\LocatorAwareTrait;

/**
 * Quem pode agir em uma pasta: só quem tem permissão de edição nela.
 */
class FormAccess
{
    use LocatorAwareTrait;

    /**
     * @param string $userId Pessoa
     * @param string $folderId Pasta
     * @return bool
     */
    public function canEditFolder(string $userId, string $folderId): bool
    {
        return $this->fetchTable('Passbolt/Folders.Folders')->exists(['id' => $folderId])
            && (new UserHasPermissionService())
                ->check(PermissionsTable::FOLDER_ACO, $folderId, $userId, Permission::UPDATE);
    }

    /**
     * Pastas que a pessoa pode editar, com o caminho completo para não confundir pastas de mesmo nome.
     *
     * @param string $userId Pessoa
     * @return array<string, string> Caminho por id
     */
    public function editableFolders(string $userId): array
    {
        $editable = $this->fetchTable('Permissions')
            ->findAllByAro(PermissionsTable::FOLDER_ACO, $userId, ['checkGroupsUsers' => true])
            ->where(['Permissions.type >=' => Permission::UPDATE])
            ->all()->extract('aco_foreign_key')->toList();
        if ($editable === []) {
            return [];
        }
        $parents = $this->fetchTable('Passbolt/Folders.FoldersRelations')->find()
            ->where(['user_id' => $userId, 'foreign_model' => 'Folder'])
            ->all()->combine('foreign_id', 'folder_parent_id')->toArray();
        $names = $this->fetchTable('Passbolt/Folders.Folders')->find()
            ->select(['id', 'name'])
            ->where(['id IN' => array_unique([...$editable, ...array_keys($parents)])])
            ->all()->combine('id', 'name')->toArray();

        $paths = [];
        foreach (array_unique($editable) as $id) {
            if (!isset($names[$id])) {
                continue;
            }
            $path = [];
            for ($at = $id, $seen = []; $at && isset($names[$at]) && !isset($seen[$at]); $at = $parents[$at] ?? null) {
                $seen[$at] = true;
                array_unshift($path, $names[$at]);
            }
            $paths[$id] = implode(' / ', $path);
        }
        asort($paths, SORT_NATURAL | SORT_FLAG_CASE);

        return $paths;
    }

    /**
     * @param string $userId Autor do formulário
     * @return \App\Model\Entity\User|null Nulo se a conta foi desativada ou excluída
     */
    public function activeUser(string $userId): ?User
    {
        /** @var \App\Model\Entity\User|null $user */
        $user = $this->fetchTable('Users')->find()->contain('Roles')
            ->where(['Users.id' => $userId, 'Users.active' => true, 'Users.deleted' => false])->first();

        return $user === null || $user->isDisabled() ? null : $user;
    }
}
