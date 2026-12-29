<?php
declare(strict_types=1);

use Migrations\AbstractMigration;
use Migrations\Db\Adapter\MysqlAdapter;

// [anima] Formulários de acesso. As respostas dos clientes nunca são gravadas nesta tabela.
class AnimaCreateForms extends AbstractMigration
{
    /**
     * @return void
     */
    public function change(): void
    {
        $this->table('anima_forms', ['id' => false, 'primary_key' => ['id'], 'collation' => 'utf8mb4_unicode_ci'])
            ->addColumn('id', 'uuid', ['null' => false])
            ->addColumn('folder_id', 'uuid', ['null' => false])
            ->addColumn('created_by', 'uuid', ['null' => false])
            ->addColumn('name', 'string', ['limit' => 100, 'null' => false])
            ->addColumn('blocks', 'text', ['limit' => MysqlAdapter::TEXT_MEDIUM, 'null' => false])
            // utf8mb4_bin: o token diferencia maiúsculas de minúsculas.
            ->addColumn('token', 'string', [
                'limit' => 43, 'null' => true, 'default' => null, 'collation' => 'utf8mb4_bin',
            ])
            ->addColumn('expires', 'datetime', ['null' => true, 'default' => null])
            ->addColumn('submitted', 'datetime', ['null' => true, 'default' => null])
            ->addColumn('submission_id', 'uuid', ['null' => true, 'default' => null])
            ->addColumn('revoked', 'datetime', ['null' => true, 'default' => null])
            ->addColumn('created', 'datetime', ['null' => false])
            ->addColumn('modified', 'datetime', ['null' => false])
            ->addIndex(['folder_id'])
            ->addIndex(['created_by'])
            ->addIndex(['token'], ['unique' => true])
            ->create();
    }
}
