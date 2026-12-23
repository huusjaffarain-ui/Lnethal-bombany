export class TouchControls {
  constructor(game) {
    this.game = game;
    this.move = { forward: false, back: false, left: false, right: false };
    this.actions = { jump: false, crouch: false, sprint: false };
    this.lookPointers = new Map();
  }

  bind(root) {
    root.querySelectorAll('[data-move]').forEach((button) => {
      const direction = button.dataset.move;
      const down = (event) => {
        event.preventDefault();
        button.setPointerCapture?.(event.pointerId);
        this.move[direction] = true;
      };
      const up = (event) => {
        event.preventDefault();
        this.move[direction] = false;
      };
      button.addEventListener('pointerdown', down);
      button.addEventListener('pointerup', up);
      button.addEventListener('pointercancel', up);
      button.addEventListener('lostpointercapture', up);
      button.addEventListener('contextmenu', (event) => event.preventDefault());
    });

    const actionMap = {
      jump: 'jump', crouch: 'crouch', sprint: 'sprint',
      interact: 'interact', light: 'light', drop: 'drop', use: 'use', inventory: 'inventory'
    };
    Object.entries(actionMap).forEach(([id, action]) => {
      const button = document.getElementById(`act-${id}`);
      if (!button) return;
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
        button.setPointerCapture?.(event.pointerId);
        if (['jump', 'crouch', 'sprint'].includes(action)) this.actions[action] = true;
        else this.game.handleAction(action);
      });
      button.addEventListener('pointerup', (event) => {
        if (['jump', 'crouch', 'sprint'].includes(action)) this.actions[action] = false;
      });
      button.addEventListener('pointercancel', () => {
        if (['jump', 'crouch', 'sprint'].includes(action)) this.actions[action] = false;
      });
    });

    const view = document.getElementById('view-capture') || root;
    view.addEventListener('pointerdown', (event) => {
      if (event.target.closest('button')) return;
      if (event.clientX < innerWidth * .45) return;
      event.preventDefault();
      view.setPointerCapture?.(event.pointerId);
      this.lookPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    });
    view.addEventListener('pointermove', (event) => {
      const previous = this.lookPointers.get(event.pointerId);
      if (!previous) return;
      event.preventDefault();
      const dx = event.clientX - previous.x;
      const dy = event.clientY - previous.y;
      this.lookPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      this.game.rotateCamera(dx, dy);
    });
    view.addEventListener('pointerup', (event) => this.lookPointers.delete(event.pointerId));
    view.addEventListener('pointercancel', (event) => this.lookPointers.delete(event.pointerId));
    window.addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.releaseAll();
    });
  }

  releaseAll() {
    for (const key of Object.keys(this.move)) this.move[key] = false;
    for (const key of Object.keys(this.actions)) this.actions[key] = false;
    this.lookPointers.clear();
  }
}
