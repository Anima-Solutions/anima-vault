<?php
declare(strict_types=1);

namespace Anima\Forms\Service;

use Anima\Forms\Model\Entity\Form;
use App\Utility\UserAccessControl;
use Cake\Datasource\Exception\RecordNotFoundException;
use Cake\Http\Exception\BadRequestException;
use Cake\Http\Exception\ConflictException;
use Cake\Http\Exception\ForbiddenException;
use Cake\Http\Exception\NotFoundException;
use Cake\I18n\DateTime;
use Cake\ORM\Locator\LocatorAwareTrait;
use Cake\Utility\Text;
use Cake\Validation\Validation;

/**
 * Ciclo de vida do formulário visto pela equipe. Toda operação confere a permissão na pasta.
 */
class FormsService
{
    use LocatorAwareTrait;

    private const VALID_FOR = '+14 days';

    /**
     * @param \Anima\Forms\Service\FormAccess $access Permissões
     */
    public function __construct(private readonly FormAccess $access = new FormAccess())
    {
    }

    /**
     * @param \App\Utility\UserAccessControl $uac Pessoa
     * @param array $data folder_id, name e blocks
     * @return \Anima\Forms\Model\Entity\Form
     */
    public function create(UserAccessControl $uac, array $data): Form
    {
        $folderId = $data['folder_id'] ?? null;
        if (!is_string($folderId) || !Validation::uuid($folderId)) {
            throw new BadRequestException('A pasta é inválida.');
        }
        $this->assertCanEdit($uac, $folderId);

        return $this->save(new Form([
            'id' => Text::uuid(),
            'folder_id' => $folderId,
            'created_by' => $uac->getId(),
        ] + $this->content($data)));
    }

    /**
     * Formulários das pastas que a pessoa pode editar, do mais novo ao mais antigo.
     *
     * @param \App\Utility\UserAccessControl $uac Pessoa
     * @return array
     */
    public function list(UserAccessControl $uac): array
    {
        $folders = $this->access->editableFolders($uac->getId());
        if ($folders === []) {
            return [];
        }

        return $this->fetchTable('Anima/Forms.Forms')->find()
            ->where(['folder_id IN' => array_keys($folders)])
            ->orderByDesc('created')
            ->all()
            ->map(fn (Form $form) => [
                'id' => $form->id,
                'name' => $form->name,
                'folder' => $folders[$form->folder_id],
                'created' => $form->created,
                'state' => $form->state(),
            ])
            ->toList();
    }

    /**
     * Cria um rascunho com o mesmo nome e os mesmos blocos. Link, prazo e envio não são copiados.
     *
     * @param \App\Utility\UserAccessControl $uac Pessoa
     * @param string $id Formulário de origem
     * @param mixed $folderId Pasta do rascunho
     * @return \Anima\Forms\Model\Entity\Form
     */
    public function duplicate(UserAccessControl $uac, string $id, mixed $folderId): Form
    {
        $source = $this->get($uac, $id);

        return $this->create($uac, ['folder_id' => $folderId, 'name' => $source->name, 'blocks' => $source->blocks]);
    }

    /**
     * @param \App\Utility\UserAccessControl $uac Pessoa
     * @param string $id Formulário
     * @return \Anima\Forms\Model\Entity\Form
     */
    public function get(UserAccessControl $uac, string $id): Form
    {
        return $this->find($uac, $id, false);
    }

    /**
     * @param \App\Utility\UserAccessControl $uac Pessoa
     * @param string $id Formulário
     * @param array $data name e blocks
     * @return \Anima\Forms\Model\Entity\Form
     */
    public function update(UserAccessControl $uac, string $id, array $data): Form
    {
        return $this->transition($uac, $id, Form::DRAFT, fn (Form $form) => $this->content($data));
    }

    /**
     * @param \App\Utility\UserAccessControl $uac Pessoa
     * @param string $id Formulário
     * @return \Anima\Forms\Model\Entity\Form
     */
    public function generateLink(UserAccessControl $uac, string $id): Form
    {
        return $this->transition($uac, $id, Form::DRAFT, function (Form $form) use ($uac): array {
            (new BlocksValidator())->assertPublishable($form->name, $form->blocks);
            (new EncryptionContext())->assertReady($form->blocks);
            EventRecord::write($uac, EventRecord::LINK_GENERATED, $form);

            return [
                'token' => rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '='),
                'expires' => new DateTime(self::VALID_FOR),
            ];
        });
    }

    /**
     * @param \App\Utility\UserAccessControl $uac Pessoa
     * @param string $id Formulário
     * @return \Anima\Forms\Model\Entity\Form
     */
    public function revoke(UserAccessControl $uac, string $id): Form
    {
        return $this->transition($uac, $id, Form::WAITING, function (Form $form) use ($uac): array {
            EventRecord::write($uac, EventRecord::LINK_REVOKED, $form);

            return ['revoked' => DateTime::now()];
        });
    }

    /**
     * Muda o formulário com a linha travada, só a partir do estado esperado.
     *
     * @param \App\Utility\UserAccessControl $uac Pessoa
     * @param string $id Formulário
     * @param string $from Estado exigido
     * @param callable $change Recebe o formulário e devolve os campos novos
     * @return \Anima\Forms\Model\Entity\Form
     */
    private function transition(UserAccessControl $uac, string $id, string $from, callable $change): Form
    {
        return $this->fetchTable('Anima/Forms.Forms')->getConnection()->transactional(
            function () use ($uac, $id, $from, $change): Form {
                $form = $this->find($uac, $id, true);
                if ($form->state() !== $from) {
                    throw new ConflictException('O formulário não está mais neste estado. Atualize a página.');
                }

                return $this->save($form->patch($change($form), ['guard' => false]));
            },
        );
    }

    /**
     * @param \App\Utility\UserAccessControl $uac Pessoa
     * @param string $id Formulário
     * @param bool $lock Trava a linha até o fim da transação
     * @return \Anima\Forms\Model\Entity\Form
     */
    private function find(UserAccessControl $uac, string $id, bool $lock): Form
    {
        $query = $this->fetchTable('Anima/Forms.Forms')->find()->where(['id' => $id]);
        try {
            /** @var \Anima\Forms\Model\Entity\Form $form */
            $form = ($lock ? $query->epilog('FOR UPDATE') : $query)->firstOrFail();
        } catch (RecordNotFoundException) {
            throw new NotFoundException('O formulário não existe.');
        }
        $this->assertCanEdit($uac, $form->folder_id);

        return $form;
    }

    /**
     * @param \App\Utility\UserAccessControl $uac Pessoa
     * @param string $folderId Pasta
     * @return void
     */
    private function assertCanEdit(UserAccessControl $uac, string $folderId): void
    {
        if (!$this->access->canEditFolder($uac->getId(), $folderId)) {
            throw new ForbiddenException('Você não pode editar esta pasta.');
        }
    }

    /**
     * @param array $data Dados recebidos
     * @return array Nome e blocos conferidos
     */
    private function content(array $data): array
    {
        $name = $data['name'] ?? '';
        if (!is_string($name) || mb_strlen($name) > 100) {
            throw new BadRequestException('O nome passa de 100 caracteres ou é inválido.');
        }

        return ['name' => trim($name), 'blocks' => (new BlocksValidator())->validate($data['blocks'] ?? [])];
    }

    /**
     * @param \Anima\Forms\Model\Entity\Form $form Formulário
     * @return \Anima\Forms\Model\Entity\Form
     */
    private function save(Form $form): Form
    {
        return $this->fetchTable('Anima/Forms.Forms')->saveOrFail($form);
    }
}
