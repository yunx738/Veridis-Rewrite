import { extensionName } from '../settings/defaults.js';
import { getAppContext } from '../host/appContext.js';

/** 只负责 Persona 描述保护控件的投影；设置与保护策略仍在别处。 */

let cachedInjectedBtn = null;
let cachedToggleButtons = [];
let lastSyncEnabled = null;
let lastPopupEl = null;
let lastPopupState = '';

export function syncPersonaDescriptionProtectionControl(options = {}) {
    const settings = getAppContext().extension_settings?.[extensionName];
    if (!settings || typeof document === 'undefined') return;

    const enabled = settings.protectPersonaDescription === true;
    const popupEl = document.getElementById('blai-purifier-popup');
    const popupState = popupEl
        ? `${popupEl.style?.display || ''}|${popupEl.classList?.contains?.('blai-is-open') ? '1' : '0'}`
        : '';
    if (!options.force
        && cachedInjectedBtn?.isConnected
        && lastSyncEnabled === enabled
        && lastPopupEl === popupEl
        && lastPopupState === popupState
        && cachedToggleButtons.every((button) => button.isConnected)) {
        return;
    }

    const updateButton = (button) => {
        if (!button) return;
        if (button.classList.contains('is-active') !== enabled) button.classList.toggle('is-active', enabled);
        const pressed = enabled ? 'true' : 'false';
        if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
        const title = enabled ? '已保护用户设定描述，点击取消保护' : '点击保护用户设定描述';
        if (button.getAttribute('title') !== title) button.setAttribute('title', title);
        const text = button.querySelector('.blai-persona-protect-text');
        const isPanelControl = Boolean(button.closest('#blai-purifier-popup'));
        const label = isPanelControl ? (enabled ? '开启' : '关闭') : (enabled ? '已保护' : '保护');
        if (text && text.textContent !== label) text.textContent = label;
        // 面板里的开关只用 FA toggle 图标，盾牌只用于酒馆页面注入的按钮。
        // 之前这里无条件改写第一个 <i>，把面板开关的 off 图标换成盾牌，
        // 于是开启态出现「盾牌 + toggle-on」两个图标叠在一起。
        if (!isPanelControl) {
            const icon = button.querySelector('i');
            const iconClass = enabled ? 'blai-ico blai-ico-shield-half' : 'blai-ico blai-ico-shield';
            if (icon && icon.className !== iconClass) icon.className = iconClass;
        }
    };

    const existingButtons = Array.from(document.querySelectorAll('.blai-persona-description-protect-toggle'));
    existingButtons.forEach(updateButton);

    let button = cachedInjectedBtn?.isConnected ? cachedInjectedBtn : null;
    if (!button) {
        const anchor = document.querySelector('[data-for="persona_description"]');
        const textarea = document.getElementById('persona_description') || document.querySelector('[name="persona_description"]');
        const heading = anchor?.closest?.('h4') || textarea?.previousElementSibling;
        if (!heading) {
            cachedInjectedBtn = null;
            cachedToggleButtons = existingButtons;
            lastSyncEnabled = enabled;
            lastPopupEl = popupEl;
            lastPopupState = popupState;
            return;
        }
        button = heading.querySelector?.('.blai-persona-description-protect-toggle') || null;
        if (!button) {
            button = document.createElement('button');
            button.type = 'button';
            button.className = `blai-persona-description-protect-toggle${enabled ? ' is-active' : ''}`;
            button.setAttribute('aria-pressed', enabled ? 'true' : 'false');
            button.setAttribute('title', enabled ? '已保护用户设定描述，点击取消保护' : '点击保护用户设定描述');
            button.innerHTML = `<i class="${enabled ? 'blai-ico blai-ico-shield-half' : 'blai-ico blai-ico-shield'}"></i><span class="blai-persona-protect-text">${enabled ? '已保护' : '保护'}</span>`;
            heading.appendChild(button);
            updateButton(button);
            existingButtons.push(button);
        }
    }

    cachedInjectedBtn = button;
    cachedToggleButtons = existingButtons;
    lastSyncEnabled = enabled;
    lastPopupEl = popupEl;
    lastPopupState = popupState;
}

