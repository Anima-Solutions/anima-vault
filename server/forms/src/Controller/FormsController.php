<?php
declare(strict_types=1);

namespace Anima\Forms\Controller;

use Anima\Forms\Model\Entity\Form;
use Anima\Forms\Service\FormAccess;
use Anima\Forms\Service\FormsService;
use App\Controller\AppController;
use Cake\Routing\Router;

/**
 * Área da equipe. Exige sessão no Vault.
 */
class FormsController extends AppController
{
    /**
     * @return void
     */
    public function page(): void
    {
        $this->set('title', 'Formulários');
        $this->viewBuilder()->setLayout('Anima/Forms.forms');
    }

    /**
     * @return void
     */
    public function index(): void
    {
        $this->assertJson();
        $this->success(null, (new FormsService())->list($this->User->getAccessControl()));
    }

    /**
     * @return void
     */
    public function folders(): void
    {
        $this->assertJson();
        $folders = [];
        foreach ((new FormAccess())->editableFolders($this->User->id()) as $id => $path) {
            $folders[] = compact('id', 'path');
        }
        $this->success(null, $folders);
    }

    /**
     * @return void
     */
    public function create(): void
    {
        $this->assertJson();
        $this->respond((new FormsService())->create($this->User->getAccessControl(), (array)$this->request->getData()));
    }

    /**
     * @param string $id Formulário
     * @return void
     */
    public function view(string $id): void
    {
        $this->assertJson();
        $this->respond((new FormsService())->get($this->User->getAccessControl(), $id));
    }

    /**
     * @param string $id Formulário
     * @return void
     */
    public function update(string $id): void
    {
        $this->assertJson();
        $data = (array)$this->request->getData();
        $this->respond((new FormsService())->update($this->User->getAccessControl(), $id, $data));
    }

    /**
     * @param string $id Formulário
     * @return void
     */
    public function link(string $id): void
    {
        $this->assertJson();
        $this->respond((new FormsService())->generateLink($this->User->getAccessControl(), $id));
    }

    /**
     * @param string $id Formulário
     * @return void
     */
    public function revoke(string $id): void
    {
        $this->assertJson();
        $this->respond((new FormsService())->revoke($this->User->getAccessControl(), $id));
    }

    /**
     * @param string $id Formulário de origem
     * @return void
     */
    public function duplicate(string $id): void
    {
        $this->assertJson();
        $folderId = $this->request->getData('folder_id');
        $this->respond((new FormsService())->duplicate($this->User->getAccessControl(), $id, $folderId));
    }

    /**
     * @param \Anima\Forms\Model\Entity\Form $form Formulário
     * @return void
     */
    private function respond(Form $form): void
    {
        $this->success(null, [
            'id' => $form->id,
            'folder_id' => $form->folder_id,
            'name' => $form->name,
            'blocks' => $form->blocks,
            'state' => $form->state(),
            'expires' => $form->expires,
            // O token vai no fragmento: o navegador não o envia, então ele não aparece em logs de acesso.
            'link' => $form->state() === Form::WAITING ? Router::url('/forms/r', true) . '#' . $form->token : null,
        ]);
    }
}
