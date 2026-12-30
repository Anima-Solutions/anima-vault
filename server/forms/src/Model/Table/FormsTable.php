<?php
declare(strict_types=1);

namespace Anima\Forms\Model\Table;

use Cake\ORM\Table;

class FormsTable extends Table
{
    /**
     * @inheritDoc
     */
    public function initialize(array $config): void
    {
        parent::initialize($config);
        $this->setTable('anima_forms');
        $this->setPrimaryKey('id');
        $this->getSchema()->setColumnType('blocks', 'json');
        $this->addBehavior('Timestamp');
    }
}
