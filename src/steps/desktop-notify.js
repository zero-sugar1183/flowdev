import { notify } from '../notify.js';

export const desktopNotify = {
  type: 'notify.desktop',
  async execute({ title = 'FlowDev', message = '' }) {
    return { sent: notify(title, message) };
  },
};
