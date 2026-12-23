export class SaveSystem {
  constructor() {
    this.key = 'deadQuotaSaveV1';
    this.data = this.load();
  }

  defaultData() {
    return {
      money: 120,
      unlocked: 1,
      quota: 150,
      quotaProgress: 0,
      pendingSale: 0,
      days: 4,
      completed: 0,
      equipment: ['flashlight'],
      settings: { sensitivity: 0.42, buttonSize: 58, transparency: 55, quality: 'high' }
    };
  }

  load() {
    let savedText;
    try {
      savedText = localStorage.getItem(this.key);
    } catch (error) {
      this.reportError(error);
      return this.defaultData();
    }
    if (!savedText) return this.defaultData();
    try {
      const saved = JSON.parse(savedText);
      return {
        ...this.defaultData(),
        ...saved,
        settings: { ...this.defaultData().settings, ...(saved.settings || {}) }
      };
    } catch (error) {
      this.reportError(error);
      return this.defaultData();
    }
  }

  save() {
    try {
      localStorage.setItem(this.key, JSON.stringify(this.data));
    } catch (error) {
      this.reportError(error);
    }
  }

  reportError(error) {
    console.error('DEAD QUOTA could not access its local save data.', error);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('save-error', { detail: error.message }));
    }
  }

  reset() { this.data = this.defaultData(); this.save(); }
}
