/*!
 * Dryer Tile for Home Assistant
 * A native-style tile and dialog for local Home Connect dryers.
 * MIT license.
 */
(() => {
  'use strict';

  const VERSION = '0.3.0';

  // ================================================================ helpers

  const el = (tag, cls, props) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    return Object.assign(node, props);
  };
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const isGone = (st) => !st || st.state === 'unavailable';
  const isKnown = (st) => !isGone(st) && st.state !== 'unknown';
  const isOn = (st) => !!st && st.state === 'on';
  const numberOf = (st) => (isKnown(st) && Number.isFinite(Number(st.state)) ? Number(st.state) : undefined);
  const OFF = 'var(--state-inactive-color, #9e9e9e)';
  const RED = 'var(--red-color, #f44336)';
  // An error keeps the device from doing its job. With a warning it still works, but somebody should take care of it.
  const WARNING = 'var(--warning-color, #ffa600)';
  const problemColor = (problem) => (problem.warning ? WARNING : RED);
  // Errors before warnings, otherwise in the given order.
  const bySeverity = (problems) => problems.sort((a, b) => !!a.warning - !!b.warning);

  const put = (text, value) => text.replace(/\{.\}/, value);

  function formatNumber(value, language, options) {
    try {
      return new Intl.NumberFormat(language, options).format(value);
    } catch (err) {
      return String(value);
    }
  }

  // Home Assistant lets people choose number punctuation independently of the language.
  function decimal(value, locale, options) {
    const { number_format: style, language } = locale;
    const languages = { comma_decimal: 'en-US', decimal_comma: 'de', space_comma: 'fr', quote_decimal: 'de-CH', none: 'en-US' };
    return formatNumber(value, style === 'system' ? undefined : languages[style] || language,
      style === 'none' ? { ...options, useGrouping: false } : options);
  }

  function clockTime(hass, date, options = {}) {
    const { language, time_format: style, time_zone: zone } = hass.locale;
    const twelve = style === '12' || (style !== '24' &&
      new Intl.DateTimeFormat(style === 'system' ? undefined : language, { hour: 'numeric' }).resolvedOptions().hour12);
    return new Intl.DateTimeFormat(language, { hour: 'numeric', minute: '2-digit', hourCycle: twelve ? 'h12' : 'h23',
      timeZone: zone === 'server' ? hass.config.time_zone : undefined, ...options }).format(date);
  }

  // A color of Home Assistant's color picker: one of the theme, or any CSS color.
  function cssColor(value) {
    if (!value || value === 'state') return undefined;
    const name = `--${value}-color`;
    if (/^[a-z-]+$/.test(value) && getComputedStyle(document.body).getPropertyValue(name).trim()) return `var(${name})`;
    return CSS.supports('color', value) ? value : undefined;
  }

  // "1 hr 45 min"
  function formatMinutes(minutes, language) {
    const unit = (value, name) => formatNumber(value, language, { style: 'unit', unit: name, unitDisplay: 'short' });
    return [minutes >= 60 && unit(Math.floor(minutes / 60), 'hour'), minutes % 60 && unit(minutes % 60, 'minute')].filter(Boolean).join(' ');
  }

  // Only the states of this device matter, of all that change in a home.
  const isSame = (old, hass, d) => !!old && !!d?.ids
    && old.devices === hass.devices && old.config === hass.config && old.entities === hass.entities
    && old.localize === hass.localize && old.locale === hass.locale
    && old.formatEntityName === hass.formatEntityName && old.formatEntityState === hass.formatEntityState && !d.ids.some((id) => old.states[id] !== hass.states[id]);

  // The chosen name: a text, or what Home Assistant's name setting made of it.
  const nameFor = (hass, st, { name }) => (typeof name === 'string' ? name : name ? hass.formatEntityName(st, name) : st.attributes.friendly_name || st.entity_id);
  // ================================================================ words every card needs

  // Only those Home Assistant has no translation for. A card adds its own in TEXT, which wins if a word is in both.
  const WORDS = {
    en: { deepLink: 'Deep link', deepLinkHint: 'Enter the part after # in the view URL. Leave empty to disable.',
      mode: 'Mode', settings: 'Settings', off: 'Off', left: '{n} left', device: 'Device', firmware: 'Firmware', upToDate: 'Up to date', update: 'Update available',
      showProblems: 'Show errors and warnings', problemsHint: 'Badge on the icon, and the message instead of the state. The pop-up always shows them.',
      stateContent: 'State content', hideState: 'Hide state', cChanged: 'Last changed', tap: 'Default: opens the pop-up' },
    de: { deepLink: 'Direktlink', deepLinkHint: 'Gib den Teil nach # in der URL der Ansicht ein. Zum Deaktivieren leer lassen.',
      mode: 'Modus', settings: 'Einstellungen', off: 'Aus', left: 'noch {n}', device: 'Gerät', firmware: 'Firmware', upToDate: 'Aktuell', update: 'Update verfügbar',
      showProblems: 'Fehler und Warnungen anzeigen', problemsHint: 'Badge am Symbol und die Meldung anstelle des Status. Das Pop-up zeigt sie immer.',
      stateContent: 'Statusinhalt', hideState: 'Status ausblenden', cChanged: 'Zuletzt geändert', tap: 'Standard: öffnet das Pop-up' },
    es: { deepLink: 'Enlace directo', deepLinkHint: 'Introduce la parte que sigue a # en la URL de la vista. Déjalo vacío para desactivar.',
      mode: 'Modo', settings: 'Ajustes', off: 'Apagado', left: 'queda {n}', device: 'Dispositivo', firmware: 'Firmware', upToDate: 'Actualizado', update: 'Actualización disponible',
      showProblems: 'Mostrar errores y avisos', problemsHint: 'Insignia en el icono y el mensaje en lugar del estado. La ventana emergente los muestra siempre.',
      stateContent: 'Contenido del estado', hideState: 'Ocultar estado', cChanged: 'Último cambio', tap: 'Por defecto: abre la ventana' },
    fr: { deepLink: 'Lien direct', deepLinkHint: 'Saisissez la partie après # dans l’URL de la vue. Laissez vide pour désactiver.',
      mode: 'Mode', settings: 'Paramètres', off: 'Éteint', left: 'reste {n}', device: 'Appareil', firmware: 'Micrologiciel', upToDate: 'À jour', update: 'Mise à jour disponible',
      showProblems: 'Afficher les erreurs et avertissements', problemsHint: 'Badge sur l\'icône et message à la place de l\'état. La fenêtre contextuelle les affiche toujours.',
      stateContent: 'Contenu de l\'état', hideState: 'Masquer l\'état', cChanged: 'Dernière modification', tap: 'Par défaut : ouvre la fenêtre' },
    it: { deepLink: 'Link diretto', deepLinkHint: 'Inserisci la parte dopo # nell’URL della vista. Lascia vuoto per disattivare.',
      mode: 'Modalità', settings: 'Impostazioni', off: 'Spento', left: 'resta {n}', device: 'Dispositivo', firmware: 'Firmware', upToDate: 'Aggiornato', update: 'Aggiornamento disponibile',
      showProblems: 'Mostra errori e avvisi', problemsHint: 'Badge sull\'icona e messaggio al posto dello stato. La finestra popup li mostra sempre.',
      stateContent: 'Contenuto dello stato', hideState: 'Nascondi stato', cChanged: 'Ultima modifica', tap: 'Predefinito: apre la finestra' },
    nl: { deepLink: 'Directe link', deepLinkHint: 'Vul het deel na # in de URL van de weergave in. Laat leeg om uit te schakelen.',
      mode: 'Modus', settings: 'Instellingen', off: 'Uit', left: 'nog {n}', device: 'Apparaat', firmware: 'Firmware', upToDate: 'Bijgewerkt', update: 'Update beschikbaar',
      showProblems: 'Fouten en waarschuwingen tonen', problemsHint: 'Badge op het pictogram en de melding in plaats van de status. De pop-up toont ze altijd.',
      stateContent: 'Inhoud van de status', hideState: 'Status verbergen', cChanged: 'Laatst gewijzigd', tap: 'Standaard: opent de pop-up' },
  };

  const texts = {};
  function textFor(language) {
    const wanted = (language || 'en').split('-')[0];
    const key = TEXT[wanted] ? wanted : 'en';
    return texts[key] = texts[key] || { ...WORDS[key], ...TEXT[key] };
  }
  // The editor form gets no data, but Home Assistant sets the page's language.
  const editorText = () => textFor(document.documentElement.lang);
  // ================================================================ Home Assistant's elements

  // Let the native tile choose and render its warning, including while Home Assistant starts.
  const MISSING_ENTITY = Symbol('missing entity');
  async function showMissingEntity(host) {
    const { entity } = host._config;
    const root = host.shadowRoot;
    const current = root.firstElementChild;
    if (current?.localName === 'hui-tile-card' && current.dataset.entity === entity) {
      current.hass = host.hass;
      return;
    }
    const pending = document.createComment(entity);
    root.replaceChildren(pending);
    const helpers = await window.loadCardHelpers();
    if (!pending.parentNode) return; // The entity arrived or the card changed while loading.
    const tile = helpers.createCardElement({ type: 'tile', entity });
    tile.dataset.entity = entity;
    tile.style.display = 'block';
    tile.style.height = '100%';
    if (host.hass) tile.hass = host.hass;
    pending.replaceWith(tile);
  }

  // Home Assistant's own cards leave taps, holds and double taps to one shared element.
  function listenForPresses(node, options) {
    customElements.whenDefined('action-handler').then(() => {
      let handler = document.body.querySelector('action-handler');
      if (!handler) document.body.append(handler = el('action-handler'));
      handler.bind(node, options);
    });
  }
  const pressOptions = ({ hold, double_tap }) => ({ hasHold: !!hold, hasDoubleClick: !!double_tap });
  function runPresses(node, actions) {
    node.addEventListener('action', (ev) => {
      ev.stopPropagation();
      const run = actions[ev.detail.action];
      if (run) run();
    });
  }

  // Home Assistant loads its controls on demand, so ask for the tile features that use them.
  let controls;
  function loadControls(entity, types) {
    if (!controls && window.loadCardHelpers) {
      controls = window.loadCardHelpers().then((helpers) => {
        for (const type of types) helpers.createCardElement({ type: 'tile', entity, features: [{ type }] });
      }).catch(() => { controls = undefined; });
    }
  }
  // ================================================================ the look

  // A card adds what only it has.
  const BASE_STYLE = `
    ha-card { height: 100%; box-sizing: border-box; display: flex; flex-direction: column; }
    ha-card:not(.plain) { transition: box-shadow .18s ease-in-out, border-color .18s ease-in-out; }
    ha-card:has(ha-tile-container[focused]) { border-color: var(--color);
      box-shadow: var(--ha-card-box-shadow, 0 0 0 0 transparent), 0 0 0 1px var(--color); }
    ha-tile-container { --tile-color: var(--color); }
    ha-tile-icon { --tile-icon-color: var(--tile-color); }
    ha-tile-badge { position: absolute; top: 3px; inset-inline-end: 3px; }
    ha-tile-badge span { font-size: 11px; font-weight: 700; line-height: 16px; }
    hui-card-features { --feature-color: var(--tile-color); }
    [slot=secondary][hidden], .row[hidden] { display: none; }
    /* Rows in the pop-up. */
    .row { position: relative; display: flex; align-items: center; gap: 10px; min-width: 0; --tile-color: var(--color); }
    .background { position: absolute; inset: -4px -8px; border-radius: var(--ha-card-border-radius, var(--ha-border-radius-lg)); overflow: hidden;
      -webkit-tap-highlight-color: transparent; --ha-ripple-color: var(--color); --ha-ripple-hover-opacity: .04; --ha-ripple-pressed-opacity: .12; }
    .background[role=button] { cursor: pointer; }
    .background:focus { outline: none; }
    .background:focus-visible { box-shadow: inset 0 0 0 2px var(--color); }
    .content { position: relative; flex: 1; min-width: 0; min-height: 42px; box-sizing: border-box; display: flex; align-items: center; gap: 10px;
      pointer-events: none; }
    .symbol { position: relative; display: flex; flex: none; }
    ha-tile-icon:not([slot=icon]) { position: relative; padding: 6px; margin: -6px; }
    ha-tile-info:not([slot=info]) { position: relative; min-width: 0; }
    .error { padding: 16px; color: var(--error-color); }
    /* The pop-up. */
    .page { display: flex; flex-direction: column; gap: 12px; }
    .page.columns { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 18px; }
    .page.lines .name, .page.lines .state { white-space: normal; overflow-wrap: anywhere; }
    .control { position: relative; flex: none; width: calc(50% - 4px); }
    .value { position: relative; flex: none; max-width: 60%; font-size: 14px; color: var(--secondary-text-color); pointer-events: none; }
    /* The value next to a finger or the mouse, with the look of that of Home Assistant's slider. */
    .bubble { position: fixed; inset: auto; margin: 0; border: 0; padding: .2em .4em; pointer-events: none; user-select: none;
      transform: translate(-50%, -100%); font-size: 14px; line-height: normal; white-space: nowrap; border-radius: 12px;
      color: var(--primary-text-color); background: var(--clear-background-color, var(--card-background-color));
      box-shadow: 0 2px 5px rgba(0, 0, 0, .2); }
    h3 { margin: 4px 0 0; font-size: 14px; font-weight: 500; line-height: 20px; color: var(--secondary-text-color); }
    hr { width: 100%; border: 0; border-top: 1px solid var(--divider-color); margin: 4px 0; }
    .arrow { position: relative; flex: none; color: var(--secondary-text-color); pointer-events: none; }
    .arrow:dir(rtl) { transform: scaleX(-1); }
    ha-control-select, ha-control-select-menu, ha-control-switch { display: block; width: 100%; }
    ha-control-select { --control-select-color: var(--color); --control-select-thickness: 36px; --control-select-border-radius: 12px;
      --control-select-button-border-radius: 12px; --control-select-padding: 0; --mdc-icon-size: 18px; font-size: 13px; font-weight: 500; }
    ha-control-select-menu { height: 36px; line-height: 1.2; --control-select-menu-height: 36px; --control-select-menu-border-radius: 12px;
      --control-select-menu-focus-color: var(--color); }
    /* Three looks: the full color for on, a light one with a colored icon for off, and grey if it cannot be used. */
    ha-control-switch { --control-switch-on-color: var(--color); --control-switch-off-color: color-mix(in srgb, var(--color) 35%, var(--card-background-color, #fff));
      --control-switch-thickness: 36px; --control-switch-border-radius: 12px; --control-switch-padding: 0px; --mdc-icon-size: 20px; }
    ha-control-switch:not(.on) ha-icon { color: var(--color); }
    .disabled ha-control-switch { --control-switch-on-color: var(--disabled-color); --control-switch-off-color: var(--disabled-color); }
    .disabled ha-control-switch ha-icon { color: #fff; }
    ha-control-button { width: 100%; height: 36px; --control-button-border-radius: 12px; --control-button-background-color: var(--color); --control-button-icon-color: var(--color); }
    .native { --feature-height: 36px; --feature-color: var(--color); }
  `;

  const EDITOR_BASE_STYLE = `
    :host { display: flex; flex-direction: column; gap: 24px; }
    ha-form { display: block; }
    ha-form[hidden] { display: none; }
    .content { display: flex; flex-direction: column; gap: 24px; padding: 12px; }
    ha-expansion-panel { --expansion-panel-content-padding: 0; --ha-card-border-radius: var(--ha-border-radius-md); }
    ha-icon { color: var(--secondary-text-color); }
  `;

  // On a phone always the full height, like Home Assistant's own details.
  const DIALOG_STYLE = `
    ha-adaptive-dialog { --ha-bottom-sheet-height: calc(100dvh - max(var(--safe-area-inset-top), 48px));
      --ha-bottom-sheet-max-height: var(--ha-bottom-sheet-height); }
    ha-adaptive-dialog.details { --dialog-content-padding: 0; }
    ha-more-info-info, ha-more-info-history-and-logbook { flex: 1; min-width: 0; }
    ha-more-info-history-and-logbook { padding: 8px 0 24px; }
  `;
  // Status and program on the left. Keep each reading with its label on the right.
  const headingStyle = (name) => `
    .${name}-heading { display: flex; gap: 12px; align-items: center; min-height: 56px; padding: 3px 0; }
    .${name}-heading .status-icon { display: grid; place-items: center; flex: 0 0 40px; height: 40px; border-radius: 50%;
      color: var(--status-color); background: color-mix(in srgb, var(--status-color) 20%, transparent); }
    .${name}-labels { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    .${name}-labels:has(> .${name}-estimate:not([hidden])) {
      display: grid; grid-template-columns: minmax(0, 1fr) var(--reading-width, 55%);
      align-items: center; column-gap: 12px;
    }
    .${name}-heading h2 { margin: 0; font-size: 20px; font-weight: 600; line-height: 1.25; align-self: end; }
    .${name}-heading p { margin: 0; color: var(--secondary-text-color); font-size: 13px; line-height: 18px; align-self: start; }
    .${name}-estimate { grid-column: 2; grid-row: 1 / 3; display: grid; gap: 4px; min-width: 0;
      color: var(--secondary-text-color); font-size: 13px; }
    .${name}-estimate > div { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
    .${name}-estimate strong { color: var(--color); font-size: 17px; font-weight: 600; text-align: end;
      font-variant-numeric: tabular-nums; overflow-wrap: normal; flex-shrink: 0; max-width: 60%; }
    @media (max-width: 365px) {
      .${name}-heading { gap: 8px; }
      .${name}-labels:has(> .${name}-estimate:not([hidden])) { column-gap: 8px; grid-template-columns: minmax(0, 1fr) var(--reading-width, 58%); }
    }
  `;
  // Keep the localized duration as the accessible name. The small units sit
  // above the baseline without changing the height of the readings.
  const HEADER_DURATION_STYLE = `
    .header-duration { white-space: nowrap; }
    .header-duration sup { font-size: .58em; line-height: 0; vertical-align: baseline;
      position: relative; top: -.56em; margin-inline-start: .06em; }
  `;

  function headerDuration(minutes, label, language) {
    const time = el('time', 'header-duration', { dateTime: 'PT' + minutes + 'M', ariaLabel: label });
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    const add = (value, unit) => time.append(formatNumber(value, language), el('sup', '', { textContent: unit }));
    if (hours) add(hours, 'h');
    if (hours && rest) time.append(' ');
    if (rest || !hours) add(rest, 'm');
    return time;
  }
  // Let the status and the readings wrap as units. Reserve the trailing 42 px
  // for power even when a long scene name pushes the readings to a second line.
  const powerHeadingStyle = (name) => headingStyle(name) + `
    .power-heading { position: relative; container: heading / inline-size; flex-wrap: wrap;
      gap: 10px 12px; --power-space: 54px; }
    .power-heading:has(.header-power[hidden]) { --power-space: 0px; }
    .power-heading .header-power { position: absolute; inset-inline-end: 0; top: min(50%, 31px); transform: translateY(-50%);
      width: 42px; height: 42px; pointer-events: auto; }
    .power-heading .header-power[hidden], .power-heading [hidden] { display: none; }
    .power-heading .heading-status { display: flex; align-items: center; gap: 12px; min-height: 42px;
      flex: 100 1 max-content; min-width: 0; max-width: calc(100% - var(--power-space)); }
    .power-heading .${name}-labels { flex: 1 1 auto; }
    .power-heading .${name}-estimate { flex: 1 1 max-content; min-width: 144px;
      max-width: calc(100% - var(--power-space)); margin-inline-end: var(--power-space); line-height: 20px; }
    .power-heading .${name}-estimate strong { font-size: 16px; overflow-wrap: anywhere; }
    .power-heading .${name}-estimate > div { overflow-wrap: anywhere; }
    @container heading (max-width: 339px) {
      .power-heading .header-power { top: 3px; transform: none; }
      .power-heading .${name}-estimate { flex-basis: 100%; max-width: 100%; margin: 0;
        grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 12px; }
      .power-heading .${name}-estimate > div { flex-direction: column; gap: 2px; line-height: 18px; }
      .power-heading .${name}-estimate strong { max-width: 100%; font-size: 17px; line-height: 20px; text-align: start; }
    }
  `;

  function powerHeading(root, status, readings, toggle) {
    root.classList.add('power-heading');
    status.classList.add('heading-status');
    const power = el('ha-control-button', 'header-power');
    power.append(el('ha-icon', '', { icon: 'mdi:power' }));
    power.onclick = () => {
      if (power.isConnected && !power.hidden && !power.disabled) toggle();
    };
    root.append(status, readings, power);
    return (label, available, supported = true) => {
      power.label = power.ariaLabel = label;
      power.hidden = !supported;
      power.disabled = !available || !supported;
    };
  }
  // ================================================================ controls of the pop-up

  // A control shows the chosen value until the device has reported it, for a few seconds at most.
  class Control {
    constructor(onChange) {
      this.onChange = onChange;
      this.root = el('div', 'control');
    }

    // With a delay, only the last of several quick changes is sent.
    choose(value, delay = 0) {
      this.held = value;
      clearTimeout(this.timer);
      const send = () => {
        this.timer = setTimeout(() => { this.held = undefined; if (this.last) this.update(this.last); }, 4000);
        this.onChange(value);
      };
      if (delay) this.timer = setTimeout(send, delay);
      else send();
      if (this.last) this.update(this.last);
    }

    update(v) {
      this.last = v;
      if (this.held !== undefined && this.held === v.value) this.held = undefined;
      this.value = this.held === undefined ? v.value : this.held;
      this.node.disabled = !!v.gone;
      this.root.classList.toggle('disabled', !!v.gone);
      this.node.label = v.name;
      this.node.ariaLabel = v.name;
      this.show(this.value, v);
    }
  }

  class Switch extends Control {
    constructor(onChange, iconOn, iconOff) {
      super(onChange);
      this.node = el('ha-control-switch');
      this.node.append(el('ha-icon', '', { slot: 'icon-on', icon: iconOn }), el('ha-icon', '', { slot: 'icon-off', icon: iconOff }));
      this.node.addEventListener('change', () => this.choose(this.node.checked));
      this.root.append(this.node);
    }

    // The color of the row can be grey while the switch is off, that of the switch is not.
    show(value, { color }) {
      this.node.checked = !!value;
      this.node.classList.toggle('on', !!value);
      if (color) this.node.style.setProperty('--color', color);
    }
  }

  // A few choices next to each other: { value, label, icon }.
  class Choice extends Control {
    constructor(onChange) {
      super(onChange);
      this.node = el('ha-control-select');
      this.node.addEventListener('value-changed', (ev) => { if (ev.detail.value !== undefined) this.choose(ev.detail.value); });
      this.root.append(this.node);
    }

    // "short" leaves out the labels if there is no room for them.
    show(value, { options, short }) {
      const key = JSON.stringify([options, short]);
      if (key !== this.key) {
        this.key = key;
        // Home Assistant puts the label below the icon, which needs more height, so both go in as the icon.
        this.node.options = options.map(({ icon, label, value: id }) => {
          const both = el('span');
          both.style.cssText = 'display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%;';
          both.append(...(icon ? [el('ha-icon', '', { icon })] : []), ...(icon && short ? [] : [label]));
          return { value: id, ariaLabel: label, icon: both };
        });
      }
      this.node.value = value;
    }
  }

  // Many choices as a drop-down.
  class Menu extends Control {
    constructor(onChange) {
      super(onChange);
      this.node = el('ha-control-select-menu', '', { showArrow: true, hideLabel: true });
      this.node.addEventListener('wa-select', (ev) => this.choose(ev.detail.item.value));
      this.root.append(this.node);
    }

    show(value, { options }) {
      // Only if they have changed, to leave an open menu alone.
      const key = JSON.stringify(options);
      if (key !== this.key) {
        this.key = key;
        this.node.options = options;
      }
      this.node.value = value;
    }
  }

  // The value next to a finger or the mouse, above everything else, because a scrolling area would cut it off.
  class Bubble {
    constructor() { this.root = el('div', 'bubble', { popover: 'manual', ariaHidden: 'true' }); }

    show(x, y, text) {
      if (!this.root.isConnected) return;
      this.root.textContent = text;
      if (!this.root.matches(':popover-open')) this.root.showPopover();
      const half = this.root.offsetWidth / 2 + 4;
      this.root.style.left = `${clamp(x, half, window.innerWidth - half)}px`;
      this.root.style.top = `${y - 4}px`;
    }

    hide() { if (this.root.matches(':popover-open')) this.root.hidePopover(); }
  }

  // One of Home Assistant's own features, next to the name of a row.
  class Native {
    constructor(feature, cls = 'control native') { this.root = el('hui-card-features', cls, { position: 'inline', features: [feature] }); }

    update({ hass, id }) {
      this.root.hass = hass;
      if (!this.root.context || this.root.context.entity_id !== id) this.root.context = { entity_id: id };
    }
  }
  // A number between a minus and a plus, as for the target temperature of a heater.
  class Stepper extends Control {
    constructor(onChange) {
      super(onChange);
      this.node = el('ha-control-number-buttons');
      this.node.addEventListener('value-changed', (ev) => { if (Number.isFinite(ev.detail.value)) this.choose(Number(ev.detail.value.toFixed(4)), 700); });
      this.root.append(this.node);
    }

    show(value, { min, max, step, unit, digits, hass }) {
      Object.assign(this.node, { min, max, step, unit, value, locale: hass.locale, formatOptions: { minimumFractionDigits: digits, maximumFractionDigits: digits } });
    }
  }
  // ================================================================ one row

  // Icon, name with state, and controls. The elements stay in place and only their values change, so an update never
  // interrupts a finger on a slider. Without an icon it is a line of a page with settings.
  let rows = 0;
  class Row {
    constructor({ onIcon, onInfo = {}, control, arrow, plain, tile }) {
      const id = `info-${rows += 1}`;
      const used = Object.values(onInfo).some(Boolean);
      const info = el('ha-tile-info', '', { id });
      info.append(this.name = el('span', 'name', { slot: 'primary' }), this.state = el('span', 'state', { slot: 'secondary' }));
      if (!plain) {
        const active = !!onIcon && Object.values(onIcon).some(Boolean);
        this.icon = el('ha-tile-icon', '', { interactive: active, actionHandlerOptions: pressOptions(onIcon || {}) });
        if (active) this.icon.style.pointerEvents = 'auto';
        // With only hold or double tap on the icon, a single tap still belongs to the tile.
        const actions = tile && active && !onIcon.tap ? { ...onIcon, tap: onInfo.tap } : onIcon;
        runPresses(this.icon, actions || {});
        this.icon.append(this.symbol = el('ha-state-icon', '', { slot: 'icon' }));
      }

      // On the dashboard Home Assistant owns the entire surface, including presses and feature placement.
      if (tile) {
        this.root = el('ha-tile-container', '', { interactive: used, actionHandlerOptions: { ...pressOptions(onInfo), disabled: !used } });
        runPresses(this.root, onInfo);
        this.icon.slot = 'icon';
        info.slot = 'info';
        this.name.id = 'name';
        this.root.append(this.icon, info);
        return;
      }

      // Dialog rows can have a trailing control, a navigation arrow or no icon at all.
      this.root = el('div', 'row');
      this.background = el('div', 'background');
      this.background.append(el('ha-ripple', '', { disabled: !used }));
      if (used) {
        this.background.setAttribute('role', 'button');
        this.background.setAttribute('aria-labelledby', id);
        this.background.tabIndex = 0;
        runPresses(this.background, onInfo);
      }
      listenForPresses(this.background, { ...pressOptions(onInfo), disabled: !used });
      const content = el('div', 'content');
      if (this.icon) {
        const box = el('div', 'symbol');
        box.append(this.icon);
        content.append(box);
      }
      content.append(info);
      this.root.append(this.background, content);
      this.control = control;
      if (control) this.root.append(control.root);
      if (arrow) this.root.append(el('ha-icon', 'arrow', { icon: 'mdi:chevron-right' }));
    }

    // A text in place of the state for now, such as the value under a finger. Without one, the state is back.
    say(text) {
      this.said = text;
      if (text !== undefined) this.state.textContent = text;
      else if (this.last) this._showState(this.last);
    }

    // Several parts. A part that is no text is for Home Assistant's own state display, which also keeps times up to date.
    _showState({ state, entity, hass }) {
      const parts = [state].flat().filter(Boolean);
      this.state.hidden = !parts.length;
      const old = [...this.state.children];
      this.state.replaceChildren(...parts.flatMap((part, i) => {
        const node = typeof part === 'string' ? part
          : Object.assign(old.find((n) => n.content === part.content) || el('state-display'), { content: part.content, stateObj: entity, hass });
        return i ? [' · ', node] : [node];
      }));
    }

    update(v) {
      this.last = v;
      this.root.hidden = !!v.hidden;
      this.root.style.setProperty('--color', v.color);
      this.name.textContent = v.name;
      if (this.said === undefined) this._showState(v);
      if (this.icon) {
        this.symbol.icon = v.icon;
        this.symbol.stateObj = v.entity;
        this.symbol.hass = v.hass;
        this.icon.accessibleLabel = v.iconLabel || v.name;
        // Older tile icons take the button name from their slotted content.
        if (this.icon.interactive && !('accessibleLabel' in Object.getPrototypeOf(this.icon))) {
          this.symbol.role = 'img';
          this.symbol.ariaLabel = this.icon.accessibleLabel;
        }
        // The number of problems, if there are several, in the color of the worst one.
        const problems = v.problems || [];
        if (problems.length) {
          if (!this.badge) {
            this.badge = el('ha-tile-badge');
            this.icon.append(this.badge);
          }
          this.badge.style.setProperty('--tile-badge-background-color', problemColor(problems[0]));
          if (problems.length > 1) this.badge.replaceChildren(el('span', '', { textContent: problems.length }));
          else this.badge.replaceChildren(el('ha-icon', '', { icon: problems[0].icon || 'mdi:exclamation-thick' }));
        } else if (this.badge) {
          this.badge.remove();
          this.badge = undefined;
        }
      }
      if (this.control) this.control.update({ name: v.name, hass: v.hass, ...v.control });
      if (v.value !== undefined) {
        if (!this.value) this.root.append(this.value = el('div', 'value'));
        this.value.textContent = v.value;
      }
    }
  }
  // ================================================================ the pop-up

  // What changes while a pop-up is open: the contexts it subscribes to, and what of Home Assistant's data each one is.
  // https://developers.home-assistant.io/docs/frontend/data#available-contexts
  const LIVE = { states: (states) => ({ states }), entities: (entities) => ({ entities }), devices: (devices) => ({ devices }),
    hassConfig: (all) => all, hassFormatters: (all) => all, hassInternationalization: (all) => all };

  // The native details combine history and logbook. Numeric sensors have no logbook entries.
  const hasHistory = (hass) => hass.config.components.includes('history');
  function showHistory(hass, id) {
    const st = hass.states[id];
    if (!st) return false;
    const { unit_of_measurement, state_class } = st.attributes;
    return hasHistory(hass) || (hass.config.components.includes('logbook') &&
      !(id.startsWith('sensor.') && (unit_of_measurement || state_class)));
  }

  // Opened through Home Assistant's dialog manager. Its pages are views inside the same dialog, with an arrow back.
  // It takes from the tile only how to read the device: read(hass). It gets the news itself, because the dashboard can
  // replace or hide the tile while the pop-up is open, for example after a lost connection. A card gives the first page (_mainPage) and those
  // that can be opened alone (_pages: name -> [page, title], or nothing if this device does not have it).
  class PagesDialog extends HTMLElement {
    constructor() {
      super();
      this.dialogNext = true;
      this.params = undefined;
    }

    connectedCallback() {
      if (!this.params) return;
      if (!this._dialog) this._build();
      if (!this._d.error) this._subscribe();
    }

    _build() {
      const { tile } = this.params;
      this._views = [];
      this._dialog = el('ha-adaptive-dialog', '', { width: 'medium' });
      this._dialog.addEventListener('closed', (ev) => {
        if (ev.target !== this._dialog) return;
        this._closed();
        this.remove();
      });
      this.attachShadow({ mode: 'open' }).append(el('style', '', { textContent: STYLE + DIALOG_STYLE }), this._dialog);
      this._hass = tile.hass;
      this._d = tile.read(this._hass, this.params.config);
      if (this._d.error) {
        queueMicrotask(() => { this._closed(); this.remove(); });
        return;
      }
      this._start();
      this._dialog.open = true;
    }

    _subscribe() {
      this._stops = new Set();
      for (const [context, read] of Object.entries(LIVE)) {
        const event = new Event('context-request', { bubbles: true, composed: true, cancelable: true });
        event.context = context;
        event.subscribe = true;
        event.callback = (value, stop) => {
          if (stop) this._stops.add(stop);
          if (!value) return;
          const old = this._hass;
          this._hass = { ...old, ...read(value) };
          if (!isSame(old, this._hass, this._d)) this.refresh();
        };
        this.dispatchEvent(event);
      }
    }

    refresh() {
      const d = this.params.tile.read(this._hass, this.params.config);
      if (d.error) this.closeDialog();
      else this._update(d);
    }

    _start() {
      const [open, title] = this._pages(this._d)[this.params.page] || [this._mainPage];
      this._openPage(open.call(this, this._d), () => title || this._d.name);
    }

    disconnectedCallback() {
      for (const stop of this._stops || []) stop();
      this._closed();
    }

    // A page is a list of rows; each has a root and an update(d).
    _row(options, read) {
      const row = new Row(options);
      return { row, root: row.root, update: (d) => row.update({ hass: d.hass, color: d.color, ...read(d) }) };
    }

    _title(text) { return { root: el('h3', '', { textContent: text }) }; }

    // Leads to another page.
    _link(title, open, read, control, plain) {
      return this._row({ arrow: true, control, plain, onInfo: { tap: () => this._openPage(open(this._d), () => title) } }, read);
    }

    _line(id, control, read) {
      return this._row({ control, onInfo: { tap: () => this._openDetails(id) } }, (d) => ({ entity: d.hass.states[id], ...read(d) }));
    }

    // "more" is what else the line shows, such as a color.
    _switchLine(id, iconOn, iconOff, name, more) {
      return this._line(id, new Switch((on) => this._call(id.split('.')[0], on ? 'turn_on' : 'turn_off', { entity_id: id }), iconOn, iconOff),
        ({ hass: { states } }) => ({ name, icon: isOn(states[id]) ? iconOn : iconOff, ...more, control: { value: isOn(states[id]), gone: isGone(states[id]) } }));
    }

    // One row for each problem that can come up while the pop-up is open.
    _problemRows(most) {
      return Array.from({ length: most }, (_, i) => this._row({ onInfo: { tap: () => this._openDetails(this._d.problems[i].st.entity_id) } },
        (d) => { const p = d.problems[i]; return p ? { name: p.name, state: p.state, icon: p.icon, color: problemColor(p) } : { name: '', hidden: true }; }));
    }

    // -------------------------------------------------------------- views

    _push(view) {
      const below = this._views[this._views.length - 1];
      if (below) {
        // A keyboard user should be able to go back without tabbing through the whole dialog.
        let focused = this.shadowRoot.activeElement;
        while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement;
        below.returnFocus = focused?.matches(':focus-visible') ? focused : undefined;
        below.scrolled = this._scrolled();
        for (const node of below.nodes) node.style.display = 'none';
        const arrow = el('ha-icon-button-prev', '', { slot: 'headerNavigationIcon' });
        arrow.addEventListener('click', () => this._goBack());
        view.back = arrow;
        view.nodes.push(arrow);
      }
      this._views.push(view);
      this._dialog.append(...view.nodes);
      this._showTop();
      view.update(this._d);
      if (below?.returnFocus) {
        requestAnimationFrame(() => {
          if (this._views.at(-1) !== view || !view.back.isConnected) return;
          // In 2026.9 only the inner icon button delegates focus.
          const root = view.back.shadowRoot;
          const button = root.delegatesFocus ? view.back : root.querySelector('ha-icon-button');
          button.focus({ preventScroll: true });
        });
      }
    }

    _openPage({ rows: list, lines, columns }, title) {
      const root = el('div', `page${lines ? ' lines' : ''}`);
      if (columns) root.classList.add('columns');
      root.append(...list.map((row) => row.root));
      this._push({ title, nodes: [root], update: (d) => { for (const row of list) if (row.update) row.update(d); } });
    }

    // One of the device's entities, without the name of the device.
    _nameOf(st) { return this._d.hass.formatEntityName(st, { type: 'entity' }) || this._d.name; }

    // Something of Home Assistant about one entity, with buttons at the top right.
    _openEntity(tag, entityId, buttons = []) {
      const { hass } = this._d;
      const content = el(tag, '', { hass, entityId });
      const name = () => this._d.hass.states[entityId] ? this._nameOf(this._d.hass.states[entityId]) : this._d.name;
      this._push({ title: name, entityId, details: true, nodes: [content, ...buttons], update: (d) => { content.hass = d.hass; } });
      return content;
    }

    // Home Assistant's own details, with the history and the settings at the top right, as in its dialog.
    _openDetails(entityId) {
      const { hass } = this._d;
      const button = (key, icon, onclick) => {
        const node = el('ha-icon-button', '', { slot: 'headerActionItems', label: hass.localize(`ui.dialogs.more_info_control.${key}`), onclick });
        node.append(el('ha-icon', '', { icon }));
        return node;
      };
      const admin = !!hass.user && hass.user.is_admin;
      const buttons = [];
      if (showHistory(hass, entityId)) buttons.push(button('history', 'mdi:chart-box-outline', () => this._openEntity('ha-more-info-history-and-logbook', entityId)));
      if (admin) {
        buttons.push(button('settings', 'mdi:cog-outline', () => this.dispatchEvent(new CustomEvent('hass-more-info',
          { detail: { entityId, view: 'settings' }, bubbles: true, composed: true }))));
      }
      const content = this._openEntity('ha-more-info-info', entityId, buttons);
      if (!admin) { content.entry = null; return; }
      hass.callWS({ type: 'config/entity_registry/get', entity_id: entityId })
        .then((entry) => { content.entry = entry; }, () => { content.entry = null; });
    }

    _goBack() {
      for (const node of this._views.pop().nodes) node.remove();
      this._showTop();
      const view = this._views.at(-1);
      const target = view.returnFocus;
      view.returnFocus = undefined;
      if (target?.isConnected) target.focus({ preventScroll: true });
    }

    _showTop() {
      const { title, nodes, details, scrolled = [] } = this._views[this._views.length - 1];
      for (const node of nodes) node.style.display = '';
      this._dialog.headerTitle = title();
      this._dialog.flexContent = !!details;
      this._dialog.classList.toggle('details', !!details);
      for (const [node, top] of scrolled) node.scrollTop = top;
    }

    // The scrolling area belongs to Home Assistant's dialog, around our content.
    _scrolled() {
      const found = [];
      for (let node = this._dialog.firstChild; node; node = node.assignedSlot || node.parentNode || node.host) {
        if (node.scrollTop) found.push([node, node.scrollTop]);
      }
      return found;
    }

    _update(d) {
      const old = this._d;
      this._d = d;
      // Rows capture entity IDs and translated labels when built. Recreate them only when their
      // structure changes, so ordinary state updates leave sliders and navigation alone.
      const componentsChanged = ['history', 'logbook', 'recorder'].some((key) =>
        old.hass.config.components.includes(key) !== d.hass.config.components.includes(key));
      if (this._pages && (old.text !== d.text || old.structure !== d.structure || componentsChanged)) {
        for (const view of this._views) for (const node of view.nodes) node.remove();
        this._views = [];
        this._start();
        return;
      }
      while (this._views.some(({ entityId }) => entityId && (!d.hass.states[entityId] || componentsChanged ||
          old.hass.locale.language !== d.hass.locale.language))) this._goBack();
      for (const view of this._views) view.update(d);
      this._dialog.headerTitle = this._views.at(-1).title();
    }

    _call(domain, service, data) {
      this.dispatchEvent(new CustomEvent('haptic', { detail: 'light', bubbles: true, composed: true }));
      this._hass.callService(domain, service, data);
    }

    _closed() {
      if (this._told) return;
      this._told = true;
      this.dispatchEvent(new CustomEvent('dialog-closed', { detail: { dialog: this.localName }, bubbles: true, composed: true }));
    }

    closeDialog() {
      // On browser or Companion Back, HA has already popped its dialog entry.
      // Restore just that entry and tell the manager to keep us on its stack.
      if (this._dialog?.open && this._views.length > 1 && history.state?.opensDialog) {
        history.pushState({ dialog: this.localName }, '');
        this._goBack();
        return false;
      }
      if (this._dialog) this._dialog.open = false;
      return true;
    }

    // card-mod calls these on every dialog, because Home Assistant's own ones have them.
    requestUpdate() {}

    get updateComplete() { return Promise.resolve(true); }
  }
  // ================================================================ a tile with features

  const POSITIONS = ['bottom', 'inline'];

  // Places, sizes and actions as on Home Assistant's own tile. A card says which features it has without a choice
  // (featuresOf) and how to build itself anew (_rebuild).
  const WithFeatures = (Base) => class extends Base {
    _checkFeatures({ features, features_position: position }) {
      if (features && !Array.isArray(features)) throw new Error('Set features to a list');
      if (position && !POSITIONS.includes(position)) throw new Error(`Set features_position to ${POSITIONS.join(' or ')}`);
    }

    // Set by the dashboard: "grid" in a section, where a card has a fixed number of rows.
    set layout(layout) {
      if (layout === this._place) return;
      this._place = layout;
      this._rebuild();
    }

    get layout() { return this._place; }

    // Inline puts the first feature next to the name and the others below, in two columns.
    get _layout() {
      const { features, position } = featuresOf(this._config || {});
      const shown = features.filter((feature) => this._isUseful(feature));
      if (position !== 'inline') return { inline: [], below: shown, columns: 1 };
      const below = shown.slice(1);
      return { inline: shown.slice(0, 1), below, columns: clamp(below.length, 1, 2) };
    }

    _isUseful() { return true; }

    getCardSize() { return 1 + Math.ceil(this._layout.below.length / this._layout.columns); }

    // Half the width like Home Assistant's own tile, unless a feature is next to the name.
    getGridOptions() {
      const rows = this.getCardSize();
      return { columns: this._layout.inline.length ? 12 : 6, rows, min_columns: 6, min_rows: rows };
    }

    // What a tap, a hold and a double tap do, on the tile or on its icon ("icon_"). Home Assistant runs the actions.
    // Undefined if there is nothing to do.
    _presses(prefix, tap) {
      const run = (action, ours) => {
        const config = this._config[`${prefix}${action}_action`];
        if (!config) return ours;
        if (config.action === 'none') return undefined;
        const detail = { config: { entity: this._config.entity, [`${action}_action`]: config }, action };
        return () => this.dispatchEvent(new CustomEvent('hass-action', { detail, bubbles: true, composed: true }));
      };
      return { tap: run('tap', tap), hold: run('hold'), double_tap: run('double_tap') };
    }

    _tileIconLabel(name, defaultAction, i18n = this._hass) {
      const action = this._config.icon_tap_action?.action ?? defaultAction;
      return action === 'toggle' ? i18n.localize('ui.card.tile.icon_toggle', { name }) || name : name;
    }

    _arrange(card, row) {
      card.append(row.root);
      const { inline, below, columns } = this._layout;
      row.root.featurePosition = inline.length ? 'inline' : 'bottom';
      row.root.fixedInfoHeight = this._place === 'grid' && this._config.grid_options?.rows !== 'auto';
      if (inline.length || below.length) {
        card.setAttribute('role', 'group');
        card.setAttribute('aria-labelledby', 'name');
      }
      this._features = [];
      this._inline = inline.length ? this._featureList(inline, 'inline') : undefined;
      if (this._inline) row.root.append(this._inline);
      if (below.length) row.root.append(this._featureList(below, 'bottom', columns));
    }

    // Home Assistant's own list of features, as in its tile.
    _featureList(features, position, columns = 1) {
      const list = el('hui-card-features', 'features', { slot: position === 'inline' ? 'features-inline' : 'features', hass: this._hass, context: { entity_id: this._config.entity }, color: this._featureColor, position, columns, features });
      this._features.push(list);
      return list;
    }

    get _featureColor() { return this._config.color; }

    _showDialog(tag, params) {
      this.dispatchEvent(new CustomEvent('show-dialog', {
        detail: { dialogTag: tag, dialogImport: () => customElements.whenDefined(tag), dialogParams: { tile: this, ...params } },
        bubbles: true,
        composed: true,
      }));
    }
  };

  // Lets any other card or badge on the same page open the pop-up, or one of its pages, with Home Assistant's action for
  // custom cards, for example: { action: fire-dom-event, dyson_tile: { entity: fan.living_room, page: air_quality } }.
  // "tiles" are those on the page: they have open(), and _canOpen once they have something to show.
  function listenForOpening(key, tiles) {
    window.addEventListener('ll-custom', ({ detail }) => {
      const { entity, page } = (detail && detail[key]) || {};
      const tile = entity && [...tiles].find((one) => one._canOpen && one._config.entity === entity);
      if (tile) tile.open(page);
    });
  }
  // ================================================================ the tile

  // Without a choice, the card's DEFAULT_FEATURE is next to the name.
  const featuresOf = ({ features, features_position }) => (features ? { features, position: features_position || 'bottom' }
    : { features: [DEFAULT_FEATURE], position: features_position || 'inline' });

  // The pop-up always lists the problems, the tile only if they are wanted.
  const problemsOnTile = (d, config) => (d.gone || config.show_problems === false ? [] : d.problems);

  // Everything on the page that has a refresh() for news that do not come with "hass".
  const watchers = new Set();

  // The row with its features. A card gives its data (_read), what depends on them (_look), and says what a tap on the
  // icon does if it is not the pop-up.
  class BaseTile extends WithFeatures(HTMLElement) {
    connectedCallback() { watchers.add(this); }

    disconnectedCallback() { watchers.delete(this); }

    setConfig(config) {
      const { domain, example } = this.constructor;
      if (!config || typeof config.entity !== 'string' || !config.entity.startsWith(`${domain}.`)) throw new Error(`Set entity to ${example}`);
      this._checkFeatures(config);
      this._config = config;
      this._rebuild();
    }

    _rebuild() {
      this._row = undefined;
      this.refresh();
    }

    set hass(hass) {
      const old = this._hass;
      this._hass = hass;
      for (const node of this._features || []) node.hass = hass;
      if (!isSame(old, hass, this.data)) this.refresh();
    }

    get hass() { return this._hass; }

    call(domain, service, data) {
      this.dispatchEvent(new CustomEvent('haptic', { detail: 'light', bubbles: true, composed: true }));
      this._hass.callService(domain, service, data);
    }

    _pressIcon() { this.open(); }

    get _canOpen() { return !!this.data && !this.data.error; }

    // Also for the pop-up, even if this tile is no longer on the page.
    read(hass, config = this._config) { return this._read(hass, config); }

    refresh() {
      if (!this._config || !this._hass) return;
      const d = this.data = this.read(this._hass);
      loadControls(this._config.entity, this.constructor.controls);
      if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
      if (d.error) {
        this._row = undefined;
        this._features = [];
        if (d.error === MISSING_ENTITY) return showMissingEntity(this);
        const card = el('ha-card');
        card.append(el('div', 'error', { textContent: d.error }));
        this.shadowRoot.replaceChildren(el('style', '', { textContent: STYLE }), card);
        return;
      }
      if (!this._row) this._build();
      const look = this._look(d);
      this._row.update({ hass: this._hass, name: d.name, iconLabel: this._tileIconLabel(d.name, this.constructor.iconAction),
        state: this._config.hide_state ? undefined : stateContent(d, this._config), problems: problemsOnTile(d, this._config), ...look });
      // For the frame of the card and the features below the row.
      this._card.style.setProperty('--color', look.color);
      this._checkLink();
    }

    _build() {
      this._row = new Row({ tile: true, onInfo: this._presses('', () => this.open()), onIcon: this._presses('icon_', () => this._pressIcon()) });
      this._card = el('ha-card');
      this._arrange(this._card, this._row);
      this.shadowRoot.replaceChildren(el('style', '', { textContent: STYLE }), this._card);
    }

    open(page) { this._showDialog(`${this.localName}-dialog`, { config: this._config, page }); }
  }
  // ================================================================ the editor

  // Folded sections, with the names and icons of Home Assistant's own tile. "flatten" keeps the options on one level.
  const section = (name, icon, schema, more) => ({ type: 'expandable', name, icon, flatten: true, schema, ...more });
  const contentSection = (text, without = []) => section('content', 'mdi:text-short', [
    { name: 'name', selector: { entity_name: {} }, context: { entity: 'entity' } },
    { name: 'icon', selector: { icon: {} }, context: { icon_entity: 'entity' } },
    { name: 'color', selector: { ui_color: { default_color: 'state', include_state: true } } },
    { name: 'hide_state', selector: { boolean: {} } },
    // Home Assistant's own list of state contents has no room for those of the card.
    { name: 'state_content', visible: { field: 'hide_state', operator: 'not_eq', value: true },
      selector: { select: { multiple: true, reorder: true, mode: 'dropdown', options: Object.entries(STATE_CONTENT).map(([value, key]) => ({ value, label: text[key] })) } } },
    { name: 'deep_link', selector: { text: {} } },
    { name: 'show_problems', selector: { boolean: {} } },
  ].filter(({ name }) => !without.includes(name)));
  const interactionsSection = () => section('interactions', 'mdi:gesture-tap', [
    { name: 'tap_action', selector: { ui_action: {} } },
    { name: 'icon_tap_action', selector: { ui_action: {} } },
    { name: '', type: 'optional_actions', flatten: true, schema: ['hold_action', 'icon_hold_action', 'double_tap_action', 'icon_double_tap_action']
      .map((name) => ({ name, selector: { ui_action: { default_action: 'none' } } })) },
  ]);

  // The labels and helper texts of these sections, with those of the card. Without one, Home Assistant's own is used.
  const fieldTexts = (text, labels = {}, helpers = {}) => {
    const label = { deep_link: text.deepLink, entity: text.entity, state_content: text.stateContent, hide_state: text.hideState, show_problems: text.showProblems, ...labels };
    const helper = { deep_link: text.deepLinkHint, state_content: text.content, show_problems: text.problemsHint, tap_action: text.tap, icon_tap_action: text.tap, ...helpers };
    return { computeLabel: ({ name }) => label[name], computeHelper: ({ name }) => helper[name] };
  };

  // Forms, with Home Assistant's own list of features as the last section, as in the editor of its tile.
  class TileEditor extends HTMLElement {
    // Settings that are on unless somebody turns them off, so they only leave something behind while they are off.
    get _onByDefault() { return ['show_problems']; }

    _shown(config) { return { ...Object.fromEntries(this._onByDefault.map((key) => [key, true])), ...config }; }

    _clean(config) { return Object.fromEntries(Object.entries(config).filter(([key, value]) => !(value && this._onByDefault.includes(key)))); }

    setConfig(config) {
      this._config = config;
      this._update();
    }

    set hass(hass) {
      this._hass = hass;
      this._update();
    }

    _change(config) {
      this.dispatchEvent(new CustomEvent('config-changed', { detail: { config }, bubbles: true, composed: true }));
    }

    _changeFeatures(change) {
      const { features, position } = featuresOf(this._config);
      this._change({ ...this._config, features, features_position: position, ...change });
    }

    // From 2027.1 on, the list of features is an official field of a form. Before, it is an element that comes
    // with the editor of Home Assistant's own tile.
    _buildList() {
      const [year, month] = this._hass.config.version.split('.').map(Number);
      if (year > 2027 || (year === 2027 && month >= 1)) {
        return this._form([{ name: 'features', selector: { ui_card_features: { types: FEATURES } }, context: { entity_id: 'entity' } }],
          ({ features = [] }) => this._changeFeatures({ features }));
      }
      if (!customElements.get('hui-card-features-editor')) {
        window.loadCardHelpers().then(({ createCardElement }) => createCardElement({ type: 'tile', entity: this._config.entity })
          .constructor.getConfigElement()).catch(() => {});
      }
      const list = el('hui-card-features-editor', '', { featuresTypes: FEATURES });
      list.addEventListener('features-changed', (ev) => {
        ev.stopPropagation();
        this._changeFeatures({ features: ev.detail.features });
      });
      // The pencil of a feature that has options of its own: Home Assistant's dialog shows them.
      list.addEventListener('edit-detail-element', (ev) => {
        ev.stopPropagation();
        const { index } = ev.detail.subElementConfig;
        this.dispatchEvent(new CustomEvent('edit-sub-element', { detail: {
          type: 'feature',
          config: list.features[index],
          context: list.context,
          saveConfig: (feature) => this._changeFeatures({ features: featuresOf(this._config).features.map((old, i) => (i === index ? feature : old)) }),
        }, bubbles: true, composed: true }));
      });
      return list;
    }

    _form(schema, changed = (value) => this._change(value)) {
      const generic = 'ui.panel.lovelace.editor.card.generic.';
      const node = el('ha-form', '', {
        schema,
        computeLabel: (field) => (field.name === 'features' && field.selector ? '' : this._labels.computeLabel(field) || this._hass.localize(generic + field.name)
          || this._hass.localize(`ui.panel.lovelace.editor.card.tile.${field.name}`) || field.name),
        computeHelper: (field) => this._labels.computeHelper(field),
      });
      node.addEventListener('value-changed', (ev) => {
        ev.stopPropagation();
        changed(ev.detail.value);
      });
      return node;
    }

    // What else belongs into the section with the features.
    _moreOfFeatures() { return []; }

    _build() {
      const sections = this._sections();
      const tile = 'ui.panel.lovelace.editor.card.tile.features_position_options.';
      this._position = this._form([{ name: 'features_position', required: true, selector: { select: { mode: 'box',
        options: POSITIONS.map((value) => ({
          value,
          label: this._hass.localize(tile + value),
          description: this._hass.localize(`${tile}${value}_description`),
          image: { src: `/static/images/form/tile_features_position_${value}.svg`,
            src_dark: `/static/images/form/tile_features_position_${value}_dark.svg`, flip_rtl: true },
        })) } } }], ({ features_position }) => this._changeFeatures({ features_position }));
      this._list = this._buildList();
      const content = el('div', 'content');
      content.append(this._list, this._position, ...this._moreOfFeatures());
      const panel = el('ha-expansion-panel', '', { outlined: true, header: this._hass.localize('ui.panel.lovelace.editor.card.generic.features') });
      panel.append(el('ha-icon', '', { slot: 'leading-icon', icon: 'mdi:list-box' }), content);
      (this.shadowRoot || this.attachShadow({ mode: 'open' })).replaceChildren(el('style', '', { textContent: EDITOR_STYLE }), ...sections, panel);
    }

    _update() {
      if (!this._config || !this._hass) return;
      const language = this._hass.locale.language;
      if (!this.shadowRoot || language !== this._language) {
        this._language = language;
        this._text = textFor(language);
        this._key = undefined;
        this._build();
      }
      const { features, position } = featuresOf(this._config);
      for (const form of [...this._forms, this._position]) form.hass = this._hass;
      for (const form of this._forms) form.data = this._config;
      this._position.data = { features_position: position };
      this._position.hidden = !features.length;
      // The same list as long as nothing has changed: it tells the features apart by their objects.
      const key = JSON.stringify([this._config.entity, features]);
      if (key !== this._key) {
        this._key = key;
        this._list.features = features;
        // As a field of a form.
        this._list.data = { entity: this._config.entity, features };
      }
      this._list.hass = this._hass;
      if (!this._list.context || this._list.context.entity_id !== this._config.entity) this._list.context = { entity_id: this._config.entity };
      if (this._fill) this._fill();
    }
  }
  // Optional for tiles with a dialog. Home Assistant uses location-changed for its
  // own navigation. A direct link can arrive before either the tile or its data.
  const linkEvents = ['location-changed', 'hashchange', 'popstate'];
  const WithDeepLink = (Base) => class extends Base {
    connectedCallback() {
      super.connectedCallback();
      for (const event of linkEvents) window.addEventListener(event, this._checkLink);
      this._checkLink();
    }

    disconnectedCallback() {
      for (const event of linkEvents) window.removeEventListener(event, this._checkLink);
      cancelAnimationFrame(this._linkFrame);
      this._linkFrame = undefined;
      super.disconnectedCallback();
    }

    _checkLink = () => {
      if (!this._config?.deep_link || !location.hash || !this.isConnected || !this._canOpen || this._linkFrame !== undefined) return;
      // Let the view finish mounting, then recheck in case navigation replaced it.
      this._linkFrame = requestAnimationFrame(() => {
        this._linkFrame = undefined;
        const link = this._config.deep_link;
        if (!this._canOpen || typeof link !== 'string' || !location.hash) return;
        const url = new URL(location.href);
        const hash = url.hash;
        url.hash = link.trim();
        if (url.hash !== hash) return;
        // Consume once before HA pushes its dialog history entry. Back and close
        // then return to the view without opening the dialog again.
        url.hash = '';
        history.replaceState(history.state, '', url);
        this.open();
      });
    };
  };

  // Short summaries of Bosch's program guide and the WRB247C40 manual, sections 8, 12, 14 and 16.
  // Keep the language order used by text.js. The keys describe choices, never commands.
  const guideText = {
    programGuide: ['Program guide', 'Programmhilfe', 'Guía de programas', 'Guide des programmes', 'Guida ai programmi', 'Programmagids'],
    targetGuide: ['Drying target guide', 'Hilfe zum Trockenziel', 'Guía de secado', 'Guide de séchage', 'Guida ai livelli di asciugatura', 'Gids voor droogtegraden'],
    maxLoad: ['Max. dry load', 'Max. Trockengewicht', 'Carga seca máx.', 'Poids sec max.', 'Carico asciutto max.', 'Max. droog gewicht'],
    selectedChoice: ['Selected', 'Gewählt', 'Selección', 'Sélection', 'In uso', 'Gekozen'],
    guide_irondry: [
      'Leaves single-layer items slightly damp for ironing. Iron or hang them up promptly to reduce creasing.',
      'Einlagige Wäsche bleibt leicht feucht. Gleich bügeln oder aufhängen, damit sie weniger knittert.',
      'Deja las prendas de una capa algo húmedas. Plánchalas o cuélgalas enseguida para evitar arrugas.',
      'Le linge simple épaisseur reste légèrement humide. Repassez-le ou suspendez-le aussitôt pour éviter les plis.',
      'I capi a uno strato restano leggermente umidi. Stirali o appendili subito per limitare le pieghe.',
      'Laat enkellaags wasgoed licht vochtig. Strijk het meteen of hang het op om kreuken te beperken.'],
    guide_cupboarddry: [
      'For everyday, single-layer items you want to put away without ironing.',
      'Für normale, einlagige Wäsche, die ohne Bügeln in den Schrank kommt.',
      'Para prendas de una capa que quieras guardar sin planchar.',
      'Pour ranger le linge courant simple épaisseur sans le repasser.',
      'Per riporre i capi di tutti i giorni a uno strato senza stirarli.',
      'Voor dagelijks wasgoed van één laag dat je zonder strijken wilt opbergen.'],
    guide_cupboarddryplus: [
      'For thick or layered items that stay damp in places after a standard cycle.',
      'Für dicke oder mehrlagige Stücke, die sonst stellenweise feucht bleiben.',
      'Para prendas gruesas o de varias capas que suelen quedar húmedas en algunas zonas.',
      'Pour les articles épais ou à plusieurs couches qui restent humides par endroits.',
      'Per capi spessi o a più strati che tendono a restare umidi in alcuni punti.',
      'Voor dik of meerlaags wasgoed dat plaatselijk vochtig blijft.'],
    guide_cotton: [
      'For sturdy, heat-resistant cotton or linen. Choose cupboard dry for single layers or iron dry if you plan to iron them.',
      'Für robuste, hitzebeständige Baumwolle und Leinen. Schranktrocken für einlagige Wäsche, bügeltrocken zum anschließenden Bügeln.',
      'Para algodón o lino resistentes al calor. Elige secado para guardar o para planchar según lo que vayas a hacer después.',
      'Pour le coton et le lin résistants à la chaleur. Choisissez prêt à ranger pour une seule épaisseur ou prêt à repasser avant le repassage.',
      'Per cotone e lino resistenti al calore. Scegli pronto armadio per i capi a uno strato o pronto stiro se devi stirarli.',
      'Voor stevig, hittebestendig katoen en linnen. Kies kastdroog voor één laag of strijkdroog als je wilt strijken.'],
    guide_cottoneco: [
      'For sturdy cotton and linen. Choose this energy-saving cycle for a normal load of wet cotton.',
      'Für robuste Baumwolle und Leinen. Spart Energie beim Trocknen normal nasser Baumwolle.',
      'Para algodón y lino resistentes. Ahorra energía al secar algodón con humedad normal.',
      'Pour le coton et le lin résistants. Économise de l’énergie pour une charge de coton normalement humide.',
      'Per cotone e lino resistenti. Risparmia energia con un carico di cotone normalmente umido.',
      'Voor stevig katoen en linnen. Bespaart energie bij normaal nat katoen.'],
    guide_bedlinens: [
      'For cotton sheets, duvet covers and pillowcases. The drum motion helps large pieces dry.',
      'Für Laken, Bett- und Kissenbezüge aus Baumwolle. Die Trommelbewegung ist auf große Stücke abgestimmt.',
      'Para sábanas y fundas de algodón. El tambor adapta el movimiento a las prendas grandes.',
      'Pour draps, housses de couette et taies en coton. Le mouvement du tambour facilite le séchage des grandes pièces.',
      'Per lenzuola, copripiumini e federe di cotone. Il cestello si muove in modo adatto ai capi grandi.',
      'Voor katoenen lakens, dekbedovertrekken en slopen. De trommelbeweging is afgestemd op grote stukken.'],
    guide_shirtblouses: [
      'For cotton, linen, synthetics or blends. Dry up to five at once, then hang or iron them to distribute the remaining moisture evenly.',
      'Für Baumwolle, Leinen, Synthetik oder Mischgewebe. Bis zu fünf Stück trocknen, dann aufhängen oder bügeln, damit sich die Restfeuchte verteilt.',
      'Para algodón, lino, sintéticos o mezclas. Seca hasta cinco prendas y cuélgalas o plánchalas para repartir la humedad.',
      'Pour coton, lin, synthétiques ou mélanges. Séchez cinq pièces au maximum puis suspendez-les ou repassez-les pour répartir l’humidité.',
      'Per cotone, lino, sintetici o misti. Asciuga fino a cinque capi, poi appendili o stirali per distribuire l’umidità residua.',
      'Voor katoen, linnen, synthetische stoffen of mengsels. Droog maximaal vijf stuks en hang ze daarna op of strijk ze om het vocht te verdelen.'],
    guide_towels: [
      'For sturdy cotton or linen towels and bathrobes. Shake out each item before loading.',
      'Für robuste Handtücher und Bademäntel aus Baumwolle oder Leinen. Vor dem Einlegen einzeln ausschütteln.',
      'Para toallas y albornoces resistentes de algodón o lino. Sacude cada pieza antes de cargarla.',
      'Pour serviettes et peignoirs résistants en coton ou lin. Secouez chaque pièce avant le chargement.',
      'Per asciugamani e accappatoi resistenti in cotone o lino. Scuoti ogni capo prima di caricarlo.',
      'Voor stevige katoenen of linnen handdoeken en badjassen. Schud elk stuk eerst uit.'],
    guide_synthetic: [
      'For synthetics and blends such as polyester or nylon. Check the care label for heat restrictions.',
      'Für Kunstfasern wie Polyester oder Nylon und Mischgewebe. Temperaturhinweise auf dem Etikett beachten.',
      'Para sintéticos como poliéster o nailon y mezclas. Consulta la temperatura en la etiqueta.',
      'Pour synthétiques et mélanges, dont polyester et nylon. Vérifiez la température sur l’étiquette.',
      'Per sintetici come poliestere o nylon e tessuti misti. Controlla la temperatura in etichetta.',
      'Voor synthetische stoffen zoals polyester of nylon en gemengde stoffen. Controleer de temperatuur op het label.'],
    guide_mix: ['For loads combining cotton and synthetics.', 'Für gemischte Ladungen aus Baumwolle und Synthetik.', 'Para cargas de algodón y sintéticos juntos.', 'Pour sécher ensemble coton et synthétiques.', 'Per carichi di cotone e sintetici insieme.', 'Voor katoen en synthetische stoffen in één lading.'],
    guide_delicates: ['For delicate satin, synthetics and blends suitable for tumble drying.', 'Für trocknergeeignete empfindliche Stücke aus Satin, Synthetik und Mischgewebe.', 'Para satén, sintéticos y mezclas delicadas aptas para secadora.', 'Pour satin, synthétiques et mélanges délicats adaptés au sèche-linge.', 'Per raso, sintetici e misti delicati adatti all’asciugatrice.', 'Voor kwetsbaar satijn, synthetische en gemengde stoffen die in de droger mogen.'],
    guide_hygiene: ['For sturdy cotton and linen that can withstand a boil wash when extra hygiene matters.', 'Für kochfeste Baumwolle und Leinen bei erhöhtem Hygienebedarf.', 'Para algodón y lino aptos para lavado a alta temperatura cuando buscas más higiene.', 'Pour le coton et le lin résistants à l’ébullition quand une hygiène renforcée est souhaitée.', 'Per cotone e lino resistenti al lavaggio a bollitura quando serve più igiene.', 'Voor kookbestendig katoen en linnen als extra hygiëne gewenst is.'],
    guide_sportswear: ['For quick-drying sportswear in microfibre or synthetic fabrics.', 'Für schnell trocknende Sportkleidung aus Mikrofaser oder Synthetik.', 'Para ropa deportiva de secado rápido de microfibra o fibras sintéticas.', 'Pour vêtements de sport à séchage rapide en microfibre ou synthétique.', 'Per capi sportivi ad asciugatura rapida in microfibra o sintetico.', 'Voor sneldrogende sportkleding van microvezels of synthetische stoffen.'],
    guide_silentdry: ['A quieter cycle for sturdy cotton and linen.', 'Für leises Trocknen robuster Baumwolle und Leinen.', 'Secado silencioso de algodón y lino resistentes.', 'Séchage silencieux du coton et du lin résistants.', 'Asciugatura silenziosa per cotone e lino resistenti.', 'Stillere cyclus voor stevig katoen en linnen.'],
    guide_wool: ['For washable wool suitable for tumble drying. Remove promptly at the end.', 'Für waschbare, trocknergeeignete Wolle. Nach Programmende sofort entnehmen.', 'Para lana lavable apta para secadora. Retírala al terminar.', 'Pour laine lavable compatible avec le sèche-linge. Retirez-la dès la fin.', 'Per lana lavabile adatta all’asciugatrice. Toglila subito a fine ciclo.', 'Voor wasbare wol die in de droger mag. Haal de wol er direct na afloop uit.'],
    guide_timewarm: [
      'Finish drying thick layers or slightly damp items. Stops when time runs out, even if still damp. Excludes wool and silk.',
      'Zum Nachtrocknen dicker oder leicht feuchter Stücke. Endet nach Zeit, auch bei Restfeuchte. Keine Wolle oder Seide.',
      'Para terminar de secar prendas gruesas o algo húmedas. Termina al agotarse el tiempo aunque queden húmedas. Sin lana ni seda.',
      'Pour finir de sécher les articles épais ou légèrement humides. Le cycle se termine à l’heure prévue même si le linge reste humide. Sauf laine et soie.',
      'Per completare l’asciugatura di capi spessi o umidi. Si ferma allo scadere del tempo anche se restano umidi. Esclude lana e seta.',
      'Voor het nadrogen van dikke of licht vochtige stukken. Stopt na de ingestelde tijd, ook bij restvocht. Geen wol of zijde.'],
    guide_timecold: ['Air out clothes without heat. Excludes wool and silk.', 'Zum Lüften ohne Wärme. Keine Wolle oder Seide.', 'Airea sin calor. Sin lana ni seda.', 'Aère à froid. Sauf laine et soie.', 'Arieggia senza calore. Esclude lana e seta.', 'Lucht kleding zonder warmte. Geen wol of zijde.'],
    guide_super40: ['A short cycle for lightweight cotton and synthetics.', 'Kurzes Programm für leichte Baumwolle und Synthetik.', 'Ciclo breve para algodón ligero y sintéticos.', 'Cycle court pour coton léger et synthétiques.', 'Ciclo breve per cotone leggero e sintetici.', 'Kort programma voor licht katoen en synthetische stoffen.'],
    guide_jeans: ['For denim clothing.', 'Für Kleidung aus Jeansstoff.', 'Para prendas vaqueras.', 'Pour vêtements en jean.', 'Per capi in denim.', 'Voor spijkerstof.'],
    guide_woolfinish: ['Briefly pre-dries wool. Expect some moisture to remain.', 'Trocknet Wolle kurz vor. Restfeuchte bleibt erhalten.', 'Preseca la lana brevemente. Queda algo de humedad.', 'Préséchage bref de la laine. Elle reste humide.', 'Preasciuga brevemente la lana lasciandola umida.', 'Droogt wol kort voor. De wol blijft iets vochtig.'],
    guide_downfeathers: ['For tumble-dryable down jackets and down duvets. Check the care label first.', 'Für trocknergeeignete Daunenjacken und Daunendecken. Pflegeetikett beachten.', 'Para chaquetas y edredones de plumón aptos para secadora. Consulta la etiqueta.', 'Pour vestes et couettes en duvet compatibles avec le sèche-linge. Vérifiez l’étiquette.', 'Per giacche e piumoni adatti all’asciugatrice. Controlla l’etichetta.', 'Voor donsjassen en donsdekbedden die in de droger mogen. Controleer het waslabel.'],
    guide_inbasket: [
      'For items that need a drying basket. Check that the basket fits your dryer and follow its loading instructions.',
      'Für Stücke im Trocknungskorb. Passenden Korb und dessen Beladungshinweise beachten.',
      'Para prendas que requieren un cesto compatible. Sigue las instrucciones de carga del cesto.',
      'Pour les articles nécessitant un panier compatible. Suivez les consignes de chargement du panier.',
      'Per capi che richiedono un cestello compatibile. Segui le istruzioni di carico del cestello.',
      'Voor stukken die een droogkorf nodig hebben. Gebruik een passende korf en volg de beladingsinstructies.'],
    guide_pillow: [
      'For pillows suitable for tumble drying. Shake out the filling afterwards and check the centre for damp spots.',
      'Für trocknergeeignete Kissen. Danach aufschütteln und die Füllung innen auf Restfeuchte prüfen.',
      'Para almohadas aptas para secadora. Sacude el relleno después y comprueba si el centro sigue húmedo.',
      'Pour les oreillers compatibles avec le sèche-linge. Secouez le garnissage et vérifiez si le cœur est humide.',
      'Per cuscini adatti all’asciugatrice. Scuoti l’imbottitura e verifica se il centro è ancora umido.',
      'Voor kussens die in de droger mogen. Schud de vulling op en controleer het midden op vocht.'],
    guide_quickcare: [
      'Routine appliance care with an empty drum. Follow the preparation steps in the manual when CArE appears.',
      'Einfache Gerätepflege mit leerer Trommel. Bei CArE die Vorbereitung in der Anleitung beachten.',
      'Mantenimiento básico con el tambor vacío. Si aparece CArE, sigue la preparación del manual.',
      'Entretien courant à tambour vide. Si CArE apparaît, suivez les préparatifs du manuel.',
      'Manutenzione ordinaria a cestello vuoto. Quando appare CArE segui la preparazione nel manuale.',
      'Normaal apparaatonderhoud met lege trommel. Volg bij CArE de voorbereiding in de handleiding.'],
    guide_depthcare: [
      'Intensive cleaning for deposits or odours. Empty the drum, follow the manual and allow the cycle to finish without interruption.',
      'Intensive Pflege gegen Ablagerungen und Gerüche. Trommel leeren, Anleitung beachten und nicht unterbrechen.',
      'Limpieza intensiva contra residuos y olores. Vacía el tambor, sigue el manual y no interrumpas el ciclo.',
      'Nettoyage intensif contre dépôts et odeurs. Videz le tambour, suivez le manuel et laissez le cycle se terminer sans interruption.',
      'Pulizia intensiva contro residui e odori. Svuota il cestello, segui il manuale e non interrompere il ciclo.',
      'Intensieve reiniging tegen afzettingen en geuren. Leeg de trommel, volg de handleiding en onderbreek het programma niet.'],
    guide_connecteddry: ['Uses the last wash to suggest a drying program. Both appliances need Home Connect.', 'Empfiehlt passend zur letzten Wäsche ein Programm. Beide Geräte benötigen Home Connect.', 'Sugiere un programa según el último lavado. Ambos aparatos necesitan Home Connect.', 'Propose un programme selon le dernier lavage. Les deux appareils nécessitent Home Connect.', 'Suggerisce un programma in base all’ultimo lavaggio. Entrambi gli apparecchi richiedono Home Connect.', 'Adviseert een programma op basis van de laatste wasbeurt. Beide apparaten hebben Home Connect nodig.'],
  };
  // Keep the translations for each label together.
  const translations = {
    ...guideText,
    programs: ['Programs', 'Programme', 'Programas', 'Programmes', 'Programmi', 'Programma’s'],
    cycleSettings: ['Cycle settings', 'Programmeinstellungen', 'Ajustes del ciclo', 'Réglages du cycle', 'Impostazioni del ciclo', 'Programma-instellingen'],
    favorite: ['Favorite', 'Favorit', 'Favorito', 'Favori', 'Preferito', 'Favoriet'],
    programHint: [
      'Star programs to show them first. Turn off programs to hide them from the menu. Clear a name to restore the original.',
      'Markiere Programme mit einem Stern, damit sie oben stehen. Schalte Programme aus, um sie im Menü auszublenden. Lösche den Namen, um den ursprünglichen wieder anzuzeigen.',
      'Marca con una estrella los programas que quieras ver primero. Desactiva programas para ocultarlos en el menú. Borra un nombre para restaurar el original.',
      'Marquez les programmes d’une étoile pour les afficher en premier. Désactivez les programmes à masquer dans le menu. Effacez un nom pour rétablir celui d’origine.',
      'Metti una stella ai programmi da mostrare per primi. Disattiva i programmi per nasconderli nel menu. Cancella un nome per ripristinare quello originale.',
      'Geef programma’s een ster om ze bovenaan te zetten. Schakel programma’s uit om ze in het menu te verbergen. Wis een naam om de oorspronkelijke naam te herstellen.',
    ],
    dryer: ['Dryer', 'Trockner', 'Secadora', 'Sèche-linge', 'Asciugatrice', 'Droger'],
    entity: ['Dryer operation state', 'Betriebszustand des Trockners', 'Estado de funcionamiento', 'État de fonctionnement', 'Stato di funzionamento', 'Bedrijfsstatus'],
    chooseDryer: ['Choose the operation state of a local Home Connect dryer.', 'Wähle den Betriebszustand eines lokalen Home-Connect-Trockners.', 'Elige el estado de una secadora Home Connect local.', 'Choisissez l’état d’un sèche-linge Home Connect local.', 'Scegli lo stato di un’asciugatrice Home Connect locale.', 'Kies de bedrijfsstatus van een lokale Home Connect-droger.'],
    entities: ['Entity overrides', 'Andere Entitäten wählen', 'Entidades alternativas', 'Entités de remplacement', 'Entità alternative', 'Andere entiteiten kiezen'],
    entitiesHint: [
      'The card finds your dryer’s entities automatically. Select an entity to replace a detected one or add an optional sensor. Leave other fields empty.',
      'Die Karte erkennt die Entitäten deines Trockners automatisch. Wähle eine Entität, um eine erkannte zu ersetzen oder einen optionalen Sensor hinzuzufügen. Lass die übrigen Felder leer.',
      'La tarjeta detecta las entidades de tu secadora. Elige una entidad para sustituir una detectada o añadir un sensor opcional. Deja los demás campos vacíos.',
      'La carte détecte les entités de votre sèche-linge. Choisissez une entité pour en remplacer une ou ajouter un capteur facultatif. Laissez les autres champs vides.',
      'La scheda rileva automaticamente le entità dell’asciugatrice. Scegli un’entità per sostituirne una rilevata o aggiungere un sensore opzionale. Lascia vuoti gli altri campi.',
      'De kaart vindt automatisch de entiteiten van je droger. Kies een entiteit om een gevonden entiteit te vervangen of een optionele sensor toe te voegen. Laat de overige velden leeg.',
    ],
    status: ['Cycle status', 'Programmstatus', 'Estado del ciclo', 'État du cycle', 'Stato del ciclo', 'Cyclusstatus'],
    state: ['Entity state', 'Entitätszustand', 'Estado de la entidad', 'État de l’entité', 'Stato dell’entità', 'Entiteitsstatus'],
    lastChanged: ['Last changed', 'Zuletzt geändert', 'Último cambio', 'Dernière modification', 'Ultima modifica', 'Laatst gewijzigd'],
    lastUpdated: ['Last updated', 'Zuletzt aktualisiert', 'Última actualización', 'Dernière mise à jour', 'Ultimo aggiornamento', 'Laatst bijgewerkt'],
    cycleActions: ['Dryer pause and resume', 'Trockner pausieren und fortsetzen', 'Pausar y reanudar el secado', 'Mettre en pause et reprendre', 'Pausa e ripresa del ciclo', 'Droger pauzeren en hervatten'],
    program: ['Program', 'Programm', 'Programa', 'Programme', 'Programma', 'Programma'],
    program_cottoneco: ['Cotton Eco', 'Baumwolle Eco', 'Algodón Eco', 'Coton Eco', 'Cotone Eco', 'Katoen Eco'],
    program_cottoneco_ecocottoneu23: ['Cotton Eco (EU 23)', 'Baumwolle Eco (EU 23)', 'Algodón Eco (EU 23)', 'Coton Eco (EU 23)', 'Cotone Eco (EU 23)', 'Katoen Eco (EU 23)'],
    program_delicates: ['Delicates', 'Feinwäsche', 'Delicados', 'Délicats', 'Delicati', 'Fijne was'],
    program_inbasket: ['Basket drying', 'Korbtrocknen', 'Secado en cesta', 'Séchage en panier', 'Asciugatura con cestello', 'Drogen in korf'],
    program_pillow: ['Pillows', 'Kissen', 'Almohadas', 'Oreillers', 'Cuscini', 'Kussens'],
    program_waterproof: ['Waterproofing', 'Imprägnieren', 'Impermeabilización', 'Imperméabilisation', 'Impermeabilizzazione', 'Impregneren'],
    program_wool: ['Wool', 'Wolle', 'Lana', 'Laine', 'Lana', 'Wol'],
    activeProgram: ['Active program', 'Laufendes Programm', 'Programa activo', 'Programme en cours', 'Programma in corso', 'Actief programma'],
    target: ['Drying target', 'Trockenziel', 'Nivel de secado', 'Niveau de séchage', 'Livello di asciugatura', 'Droogtegraad'],
    gentle: ['Gentle', 'Schonend', 'Suave', 'Délicat', 'Delicato', 'Behoedzaam'],
    half: ['Half load', 'Halbe Beladung', 'Media carga', 'Demi-charge', 'Mezzo carico', 'Halve belading'],
    speed: ['Speed Perfect', 'Speed Perfect', 'Speed Perfect', 'Speed Perfect', 'Speed Perfect', 'Speed Perfect'],
    estimate: ['Estimated duration {n}', 'Geschätzte Dauer {n}', 'Duración estimada {n}', 'Durée estimée {n}', 'Durata stimata {n}', 'Geschatte duur {n}'],
    shortDuration: ['Duration', 'Dauer', 'Duración', 'Durée', 'Durata', 'Duur'],
    shortEnd: ['Ends', 'Ende', 'Fin', 'Fin', 'Fine', 'Einde'],
    shortRemaining: ['Left', 'Restzeit', 'Restante', 'Restant', 'Residuo', 'Resterend'],
    powerOffCycle: ['Turn off the dryer and stop this cycle?', 'Trockner ausschalten und Programm stoppen?', '¿Apagar la secadora y detener el ciclo?', 'Éteindre le sèche-linge et arrêter ce cycle ?', 'Spegnere l’asciugatrice e interrompere il ciclo?', 'De droger uitschakelen en dit programma stoppen?'],
    finishIn: ['Finish in', 'Fertig in', 'Finalizar en', 'Fin dans', 'Fine tra', 'Klaar over'],
    targets: ['Allowed targets', 'Erlaubte Trockenziele', 'Niveles permitidos', 'Niveaux autorisés', 'Livelli consentiti', 'Toegestane droogtegraden'],
    targetHint: ['Leave empty to show all drying targets.', 'Leer lassen, um alle Trockenziele anzuzeigen.', 'Deja en blanco para mostrar todos los niveles de secado.', 'Laissez vide pour afficher tous les niveaux de séchage.', 'Lascia vuoto per mostrare tutti i livelli di asciugatura.', 'Laat leeg om alle droogtegraden te tonen.'],
    durations: ['Allowed durations', 'Erlaubte Zeiten', 'Duraciones permitidas', 'Durées autorisées', 'Durate consentite', 'Toegestane tijden'],
    durationHint: ['Leave empty for all durations. Off stays available.', 'Leer lassen für alle Zeiten. Aus bleibt verfügbar.', 'Deja en blanco para todas las duraciones. Apagado sigue disponible.', 'Laissez vide pour toutes les durées. Arrêt reste disponible.', 'Lascia vuoto per tutte le durate. Spento resta disponibile.', 'Laat leeg voor alle tijden. Uit blijft beschikbaar.'],
    wrinkle: ['Wrinkle guard', 'Knitterschutz', 'Antiarrugas', 'Antifroissage', 'Antipiega', 'Anti-kreuk'],
    child: ['Child lock', 'Kindersicherung', 'Bloqueo infantil', 'Sécurité enfants', 'Sicurezza bambini', 'Kinderslot'],
    iron: ['Iron dry', 'Bügeltrocken', 'Seco para planchar', 'Prêt à repasser', 'Pronto stiro', 'Strijkdroog'],
    cupboard: ['Cupboard dry', 'Schranktrocken', 'Seco para guardar', 'Prêt à ranger', 'Pronto armadio', 'Kastdroog'],
    cupboardPlus: ['Cupboard dry plus', 'Schranktrocken plus', 'Extra seco para guardar', 'Prêt à ranger plus', 'Pronto armadio plus', 'Kastdroog plus'],
    endSignal: ['End signal', 'Endsignal', 'Señal de fin', 'Signal de fin', 'Segnale di fine', 'Eindsignaal'],
    keySignal: ['Key signal', 'Tastenton', 'Tono de teclas', 'Son des touches', 'Suono dei tasti', 'Toetsgeluid'],
    brightness: ['Brightness', 'Helligkeit', 'Brillo', 'Luminosité', 'Luminosità', 'Helderheid'],
    lowerBrightness: ['Lower brightness', 'Helligkeit verringern', 'Bajar brillo', 'Réduire la luminosité', 'Riduci luminosità', 'Helderheid verlagen'],
    raiseBrightness: ['Raise brightness', 'Helligkeit erhöhen', 'Subir brillo', 'Augmenter la luminosité', 'Aumenta luminosità', 'Helderheid verhogen'],
    power: ['Power', 'Ein/Aus', 'Encendido', 'Alimentation', 'Alimentazione', 'Aan/uit'],
    doorState: ['Door position', 'Türstellung', 'Posición de la puerta', 'Position de la porte', 'Posizione dell’oblò', 'Deurstand'],
    doorOpened: ['Door open', 'Tür offen', 'Puerta abierta', 'Porte ouverte', 'Oblò aperto', 'Deur open'],
    reload: ['You can add laundry', 'Wäsche nachlegen möglich', 'Puedes añadir ropa', 'Ajout de linge possible', 'Puoi aggiungere bucato', 'Was toevoegen mogelijk'],
    progress: ['Cycle progress', 'Programmfortschritt', 'Progreso del ciclo', 'Progression du cycle', 'Avanzamento del ciclo', 'Cyclusvoortgang'],
    remaining: ['Time remaining', 'Restzeit', 'Tiempo restante', 'Temps restant', 'Tempo rimanente', 'Resterende tijd'],
    endTime: ['Estimated end time', 'Voraussichtliches Ende', 'Hora de fin estimada', 'Heure de fin estimée', 'Ora di fine stimata', 'Geschatte eindtijd'],
    endsAt: ['Ends at {n}', 'Endet um {n}', 'Termina a las {n}', 'Fin à {n}', 'Finisce alle {n}', 'Klaar om {n}'],
    onHold: ['End time on hold', 'Endzeit pausiert', 'Hora de fin en pausa', 'Heure de fin en pause', 'Ora di fine in pausa', 'Eindtijd gepauzeerd'],
    recommendation: ['Recommended load', 'Empfohlene Beladung', 'Carga recomendada', 'Charge conseillée', 'Carico consigliato', 'Aanbevolen belading'],
    message: ['Appliance message', 'Gerätemeldung', 'Mensaje del aparato', 'Message de l’appareil', 'Messaggio dell’apparecchio', 'Apparaatmelding'],
    energy: ['Total energy', 'Energie insgesamt', 'Energía total', 'Énergie totale', 'Energia totale', 'Totaal energieverbruik'],
    lastLoad: ['Last load', 'Letzte Ladung', 'Última carga', 'Dernière charge', 'Ultimo carico', 'Laatste lading'],
    dailyEnergy: ['Daily energy · Last 14 days', 'Energie pro Tag · Letzte 14 Tage', 'Energía diaria · Últimos 14 días', 'Énergie par jour · 14 derniers jours', 'Energia giornaliera · Ultimi 14 giorni', 'Energie per dag · Afgelopen 14 dagen'],
    remote: ['Remote control', 'Fernsteuerung', 'Control remoto', 'Commande à distance', 'Controllo remoto', 'Afstandsbediening'],
    remoteStart: ['Remote start allowed', 'Fernstart erlaubt', 'Inicio remoto permitido', 'Démarrage à distance autorisé', 'Avvio remoto consentito', 'Starten op afstand toegestaan'],
    ip: ['IP address', 'IP-Adresse', 'Dirección IP', 'Adresse IP', 'Indirizzo IP', 'IP-adres'],
    wifi: ['Wi-Fi signal', 'WLAN-Signal', 'Señal wifi', 'Signal Wi-Fi', 'Segnale Wi-Fi', 'Wifi-signaal'],
    phase: ['Program phase', 'Programmphase', 'Fase del programa', 'Phase du programme', 'Fase del programma', 'Programmafase'],
    completed: ['Completed cycles', 'Abgeschlossene Programme', 'Ciclos completados', 'Cycles terminés', 'Cicli completati', 'Voltooide cycli'],
    checkRemote: ['Check whether remote start is enabled on the dryer.', 'Prüfe, ob der Fernstart am Trockner aktiviert ist.', 'Comprueba si el inicio remoto está activado en la secadora.', 'Vérifiez si le démarrage à distance est activé sur le sèche-linge.', 'Controlla se l’avvio remoto è attivo sull’asciugatrice.', 'Controleer of starten op afstand op de droger is ingeschakeld.'],
    enableRemote: ['Turn on remote control on the dryer to start it from here.', 'Aktiviere die Fernsteuerung am Trockner, um ihn von hier aus zu starten.', 'Activa el control remoto en la secadora para iniciarla desde aquí.', 'Activez la commande à distance sur le sèche-linge pour le démarrer ici.', 'Attiva il controllo remoto sull’asciugatrice per avviarla da qui.', 'Schakel de afstandsbediening op de droger in om hem hier te starten.'],
    enableRemoteStart: ['Enable remote start on the dryer to start it from here.', 'Aktiviere den Fernstart am Trockner, um ihn von hier aus zu starten.', 'Activa el inicio remoto en la secadora para iniciarla desde aquí.', 'Activez le démarrage à distance sur le sèche-linge pour le démarrer ici.', 'Attiva l’avvio remoto sull’asciugatrice per avviarla da qui.', 'Schakel starten op afstand op de droger in om hem hier te starten.'],
    connection: ['Connection', 'Verbindung', 'Conexión', 'Connexion', 'Connessione', 'Verbinding'],
    connected: ['Connected', 'Verbunden', 'Conectada', 'Connecté', 'Connessa', 'Verbonden'],
    disconnected: ['Disconnected', 'Nicht verbunden', 'Desconectada', 'Déconnecté', 'Disconnessa', 'Niet verbonden'],
    ready: ['Ready', 'Bereit', 'Lista', 'Prêt', 'Pronta', 'Gereed'],
    inactive: ['Inactive', 'Inaktiv', 'Inactiva', 'Inactif', 'Inattiva', 'Inactief'],
    drying: ['Drying', 'Trocknet', 'Secando', 'Séchage', 'Asciugatura', 'Droogt'],
    paused: ['Paused', 'Pausiert', 'En pausa', 'En pause', 'In pausa', 'Gepauzeerd'],
    done: ['Done', 'Fertig', 'Terminado', 'Terminé', 'Finito', 'Klaar'],
    delayed: ['Delayed start', 'Startzeitvorwahl', 'Inicio diferido', 'Départ différé', 'Avvio ritardato', 'Uitgestelde start'],
    actionRequired: ['Check the dryer', 'Trockner prüfen', 'Revisa la secadora', 'Vérifiez le sèche-linge', 'Controlla l’asciugatrice', 'Controleer de droger'],
    errorState: ['Dryer error', 'Trocknerfehler', 'Error de la secadora', 'Erreur du sèche-linge', 'Errore dell’asciugatrice', 'Drogerstoring'],
    aborting: ['Stopping', 'Stoppt', 'Deteniendo', 'Arrêt en cours', 'Arresto in corso', 'Stopt'],
    unknown: ['Unknown', 'Unbekannt', 'Desconocido', 'Inconnu', 'Sconosciuto', 'Onbekend'],
    drumTurns: ['The drum may still turn', 'Die Trommel kann sich noch drehen', 'El tambor aún puede girar', 'Le tambour peut encore tourner', 'Il cestello può ancora girare', 'De trommel kan nog draaien'],
    dryingStopped: ['Drying stopped', 'Trocknen gestoppt', 'Secado detenido', 'Séchage arrêté', 'Asciugatura interrotta', 'Drogen gestopt'],
    start: ['Start', 'Starten', 'Iniciar', 'Démarrer', 'Avvia', 'Starten'],
    pause: ['Pause', 'Pause', 'Pausar', 'Pause', 'Pausa', 'Pauzeren'],
    resume: ['Resume', 'Fortsetzen', 'Reanudar', 'Reprendre', 'Riprendi', 'Hervatten'],
    stop: ['Stop', 'Stoppen', 'Detener', 'Arrêter', 'Ferma', 'Stoppen'],
    startUnavailable: ['Start unavailable', 'Start nicht möglich', 'Inicio no disponible', 'Démarrage indisponible', 'Avvio non disponibile', 'Starten niet beschikbaar'],
    resumeUnavailable: ['Resume unavailable', 'Fortsetzen nicht möglich', 'Reanudación no disponible', 'Reprise indisponible', 'Ripresa non disponibile', 'Hervatten niet beschikbaar'],
    confirmStart: ['Start the selected drying program?', 'Gewähltes Trockenprogramm starten?', '¿Iniciar el programa seleccionado?', 'Démarrer le programme sélectionné ?', 'Avviare il programma selezionato?', 'Gekozen droogprogramma starten?'],
    confirmStop: ['Stop this cycle now?', 'Dieses Programm jetzt stoppen?', '¿Detener este ciclo ahora?', 'Arrêter ce cycle maintenant ?', 'Fermare subito questo ciclo?', 'Deze cyclus nu stoppen?'],
    changeProgram: ['Change program?', 'Programm wechseln?', '¿Cambiar de programa?', 'Changer de programme ?', 'Cambiare programma?', 'Programma wijzigen?'],
    confirmProgramChange: ['Ask before changing the program', 'Vor dem Programmwechsel nachfragen', 'Preguntar antes de cambiar de programa', 'Demander avant de changer de programme', 'Chiedi prima di cambiare programma', 'Vragen voordat het programma verandert'],
    programMayStart: ['On some dryers, choosing a program starts it immediately.', 'Bei manchen Trocknern startet das Programm schon bei der Auswahl.', 'En algunas secadoras el programa empieza al seleccionarlo.', 'Sur certains sèche-linge, le programme démarre dès sa sélection.', 'Su alcune asciugatrici il programma parte appena lo selezioni.', 'Bij sommige drogers start het programma zodra je het kiest.'],
    confirm: ['Confirm', 'Bestätigen', 'Confirmar', 'Confirmer', 'Conferma', 'Bevestigen'],
    cancel: ['Cancel', 'Abbrechen', 'Cancelar', 'Annuler', 'Annulla', 'Annuleren'],
    commandFailed: ['The dryer did not accept the command.', 'Der Trockner hat den Befehl nicht angenommen.', 'La secadora no aceptó la orden.', 'Le sèche-linge a refusé la commande.', 'L’asciugatrice non ha accettato il comando.', 'De droger heeft de opdracht geweigerd.'],
    fine: ['Fine adjustments', 'Feineinstellungen', 'Ajustes finos', 'Réglages fins', 'Regolazioni fini', 'Fijnafstelling'],
    soundDisplay: ['Sound and display', 'Ton und Anzeige', 'Sonido y pantalla', 'Son et affichage', 'Audio e display', 'Geluid en scherm'],
    unavailable: ['Unavailable', 'Nicht verfügbar', 'No disponible', 'Indisponible', 'Non disponibile', 'Niet beschikbaar'],
    programUnavailable: ['Unavailable with this program: {n}.', 'Bei diesem Programm nicht verfügbar: {n}.', 'No disponible con este programa: {n}.', 'Indisponible avec ce programme : {n}.', 'Non disponibile con questo programma: {n}.', 'Niet beschikbaar bij dit programma: {n}.'],
    locked: ['Some settings are locked', 'Einige Einstellungen sind gesperrt', 'Algunos ajustes están bloqueados', 'Certains réglages sont verrouillés', 'Alcune impostazioni sono bloccate', 'Sommige instellingen zijn vergrendeld'],
    tank: ['Empty the water tank', 'Wasserbehälter leeren', 'Vacía el depósito de agua', 'Videz le bac à eau', 'Svuota il serbatoio dell’acqua', 'Leeg het waterreservoir'],
    lint: ['Clean the lint filter', 'Flusensieb reinigen', 'Limpia el filtro de pelusas', 'Nettoyez le filtre à peluches', 'Pulisci il filtro lanugine', 'Reinig het pluizenfilter'],
    selfClean: ['Clean the self-cleaning module', 'Selbstreinigungsmodul reinigen', 'Limpia el módulo de autolimpieza', 'Nettoyez le module autonettoyant', 'Pulisci il modulo autopulente', 'Reinig de zelfreinigende module'],
    care: ['Run the care program', 'Pflegeprogramm starten', 'Ejecuta el programa de mantenimiento', 'Lancez le programme d’entretien', 'Avvia il programma di manutenzione', 'Start het onderhoudsprogramma'],
    doorAlarm: ['Close the dryer door', 'Trocknertür schließen', 'Cierra la puerta de la secadora', 'Fermez la porte du sèche-linge', 'Chiudi l’oblò', 'Sluit de drogerdeur'],
    aborted: ['Program stopped', 'Programm abgebrochen', 'Programa interrumpido', 'Programme interrompu', 'Programma interrotto', 'Programma afgebroken'],
  };

  const TEXT = Object.fromEntries(['en', 'de', 'es', 'fr', 'it', 'nl'].map((lang, index) => [
    lang, Object.fromEntries(Object.entries(translations).map(([key, values]) => [key, values[index]])),
  ]));
  const INTEGRATION = 'homeconnect_ws';
  const OPERATION = 'sensor_operation_state';
  const COLOR = 'var(--state-sensor-color, var(--state-icon-color, #44739e))';
  const ACTION_ICONS = { start: 'mdi:play', pause: 'mdi:pause', resume: 'mdi:play', stop: 'mdi:stop' };
  const ENTITY_KEYS = {
    program: ['select_program'], active_program: ['sensor_active_program'], target: ['select_laundry_drying_target'],
    gentle: ['switch_laundry_gentle'], half: ['switch_half_load'], speed: ['switch_laundry_speed_perfect'],
    estimate: ['sensor_estimated_remaining_program_time'], finishIn: ['number_finish_in'],
    wrinkle: ['select_laundry_wrinkle_guard', 'switch_laundry_wrinkle_guard'], child: ['switch_child_lock'],
    iron: ['select_laundry_iron_dry_fine_adjust'], cupboard: ['select_laundry_cupboard_dry_fine_adjust'],
    cupboardPlus: ['select_laundry_cupboard_dry_plus_fine_adjust'],
    endSignal: ['select_laundry_end_signal_volume', 'switch_laundry_end_signal'], keySignal: ['select_laundry_key_signal_volume'],
    brightness: ['number_laundry_brightness', 'select_laundry_brightness'],
    power: ['switch_power_state', 'select_power_state', 'sensor_power_state'],
    door: ['sensor_door_state', 'binary_sensor_door_state'], reload: ['sensor_laundry_reload'],
    progress: ['sensor_program_progress'], remaining: ['sensor_remaining_program_time'],
    recommendation: ['sensor_laundry_load_recommendation'], message: ['sensor_laundry_message'],
    remote: ['binary_remote_control_active'], remoteStart: ['binary_remote_start_allowed'],
    ip: ['sensor_host'], wifi: ['sensor_wifi_signal_strength'], phase: ['sensor_laundry_process_phase'],
    completed: ['sensor_count_completed'],
    connection: ['binary_sensor_connection'], energy: ['sensor_energy_consumed'], ends_at: [], last_load: [],
    start: ['button_start_program'], pause: ['button_pause_program'], resume: ['button_resume_program'], stop: ['button_abort_program'],
    tank: ['binary_sensor_condensate_container_full'], lint: ['binary_sensor_lint_filter_full'],
    selfClean: ['binary_sensor_dryer_clean_self_cleaning_module'], care: ['binary_sensor_maintenance_reminder'],
    doorAlarm: ['binary_sensor_door_open'], aborted: ['binary_sensor_program_aborted'],
  };
  const ENTITY_LABELS = { active_program: 'activeProgram', ends_at: 'endTime', last_load: 'lastLoad', door: 'doorState' };
  const CYCLE_SWITCHES = ['gentle', 'half', 'speed'];
  const MAIN_SETTINGS = ['program', 'target', ...CYCLE_SWITCHES];
  const FINE = ['iron', 'cupboard', 'cupboardPlus'];
  const OPTIONS = ['wrinkle', 'child', ...FINE, 'endSignal', 'keySignal', 'brightness'];
  const ALERTS = [
    ['tank', 'mdi:water-alert-outline'], ['lint', 'mdi:air-filter'],
    ['doorAlarm', 'mdi:door-open'], ['aborted', 'mdi:stop-circle-outline'],
    ['selfClean', 'mdi:water-sync', true], ['care', 'mdi:wrench-outline', true],
  ];

  const domainOf = (id) => id.split('.')[0];
  const keyDomain = (key) => key.startsWith('binary_') ? 'binary_sensor' : key.split('_')[0];
  const domainsFor = (key) => ENTITY_KEYS[key].length ? [...new Set(ENTITY_KEYS[key].map(keyDomain))] : ['sensor'];
  const metadataMatches = (entry, key) => entry?.platform === INTEGRATION && !entry.disabled_by && !entry.hidden_by
    && domainOf(entry.entity_id) === keyDomain(key) && (entry.translation_key === key || entry.unique_id?.endsWith('-' + key)
      // The integration omits the domain prefix for its connection sensor.
      || (key === 'binary_sensor_connection' && (entry.translation_key === 'connection' || entry.unique_id?.endsWith('-connection'))));
  const localEntries = (hass, entity) => {
    const device = hass.entities?.[entity]?.device_id;
    return device ? Object.values(hass.entities).filter((entry) => entry.device_id === device && entry.platform === INTEGRATION && !entry.disabled_by && !entry.hidden && !entry.hidden_by) : [];
  };

  function isDryer(hass, entity) {
    const entry = hass.entities?.[entity];
    if (!metadataMatches(entry, OPERATION) || !entry.device_id) return false;
    const model = hass.devices?.[entry.device_id]?.model;
    if (model) return model.toLowerCase() === 'dryer';
    return localEntries(hass, entity).some((item) => ['target', 'gentle', 'wrinkle', ...FINE, 'tank']
      .some((key) => ENTITY_KEYS[key].some((candidate) => metadataMatches(item, candidate))));
  }
  const dryerEntities = (hass) => Object.keys(hass.entities || {}).filter((entity) => isDryer(hass, entity));

  function entityIds(hass, config) {
    const entries = localEntries(hass, config.entity);
    return Object.fromEntries(Object.entries(ENTITY_KEYS).map(([key, candidates]) => {
      const override = config[key];
      const id = override && domainsFor(key).includes(domainOf(override))
        && (!candidates.length || entries.some((entry) => entry.entity_id === override)) ? override
        : candidates.map((candidate) => entries.find((entry) => metadataMatches(entry, candidate))?.entity_id).find(Boolean);
      return [key, id && !hass.entities?.[id]?.hidden && !hass.entities?.[id]?.hidden_by && !hass.entities?.[id]?.disabled_by ? id : undefined];
    }));
  }

  const raw = (st) => isKnown(st) ? st.state : undefined;
  const join = (...parts) => parts.filter(Boolean).join(' · ');
  // Some models repeat the program family or add a variant absent from the integration's translations.
  function programLabel(hass, st, value, config) {
    const name = config?.programs?.[value]?.name;
    if (typeof name === 'string' && name.trim()) return name.trim();
    const label = hass.formatEntityState(st, value);
    const prefix = /^laundry[._\s-]*care[._\s-]*dryer[._\s-]*program[._\s-]+/i;
    if (!prefix.test(label)) return label;
    const text = textFor(hass.locale?.language || hass.language);
    const id = value.replace(prefix, '').toLowerCase();
    const parts = [...new Set(id.split(/[._\s-]+/))];
    const key = parts.join('_');
    if (text['program_' + key]) return text['program_' + key];
    // Try the shorter integration key before turning unknown identifiers into words.
    const short = 'laundrycare_dryer_program_' + key;
    const translated = hass.formatEntityState(st, short);
    if (translated && !prefix.test(translated)) return translated;
    return parts.map((word) => word.replace(/([a-z])(\d)/g, '$1 $2')
      .replace(/(eco|dry|care|finish|plus)$/, ' $1').trim().replace(/^\w/, (c) => c.toUpperCase())).join(' ');
  }

  function choiceLabel(hass, st, key, value, config) {
    if (value === undefined) return '';
    if (key === 'program') return programLabel(hass, st, value, config);
    if ([...FINE, 'wrinkle'].includes(key) && value === 'off') return textFor(hass.locale?.language).off;
    if (FINE.includes(key) && /^plus[1-3]$/.test(value)) return '+' + value.slice(-1);
    if (key === 'wrinkle' && /^min\d+$/.test(value)) {
      const minutes = Number(value.slice(3));
      return formatNumber(minutes, hass.locale?.language, { style: 'unit', unit: 'minute', unitDisplay: 'long' });
    }
    return hass.formatEntityState(st, value);
  }

  function wrinkleChoices(st, allowed) {
    const choices = Array.isArray(st?.attributes.options) ? st.attributes.options : [];
    const minutes = (value) => value === 'off' ? 0 : Number(value.slice(3));
    return choices.filter((value) => value === 'off' || !Array.isArray(allowed) || !allowed.length || allowed.includes(value))
      .sort((a, b) => minutes(a) - minutes(b));
  }

  function setting(d, key) {
    const st = d.entities[key];
    const domain = d.mapping[key] && domainOf(d.mapping[key]);
    const value = raw(st);
    const offered = key === 'wrinkle' ? wrinkleChoices(st, d.config.wrinkle_durations)
      : domain === 'select' && Array.isArray(st?.attributes.options) ? st.attributes.options : [];
    const targets = d.config.drying_targets;
    const options = key === 'program' ? offered.filter((id) => d.config.programs?.[id]?.enabled !== false)
      : key === 'target' && Array.isArray(targets) && targets.length ? offered.filter(id => targets.includes(id))
      : offered;
    const readonly = st?.attributes.readonly === true || domain === 'sensor';
    const range = domain === 'number' && !!st && ['min', 'max', 'step'].every((item) => Number.isFinite(st.attributes[item])) && st.attributes.step > 0;
    const writable = (key !== 'finishIn' || (d.status === 'ready' && !!d.program)) && !!st && d.connected && !isGone(st) && !readonly && !(key === 'program' && d.off) && (
      (domain === 'select' && options.length > 0)
      || (domain === 'switch' && ['on', 'off'].includes(value))
      || (domain === 'number' && range && numberOf(st) !== undefined));
    return { st, domain, value, options, writable, readonly, label: st && choiceLabel(d.hass, st, key, value, d.config) };
  }

  const durationUnit = (st) => ({ s: 1000, min: 60000, h: 3600000, d: 86400000 })[st?.attributes.unit_of_measurement];
  function duration(st) {
    const multiplier = durationUnit(st);
    const value = numberOf(st);
    return multiplier && value >= 0 ? value * multiplier : undefined;
  }

  function endTime(hass, ends, remaining, time) {
    const reported = ends && Date.parse(raw(ends));
    const estimate = time && Date.parse(time.last_updated || time.last_changed) + remaining;
    // A remaining-time sample is anchored to its update, even after reopening the card.
    const end = estimate > Date.now() ? estimate : reported > Date.now() ? reported : undefined;
    if (!end) return '';
    return clockTime(hass, end);
  }

  function readDryer(hass, config) {
    const operation = hass.states[config.entity];
    if (!operation) return { error: MISSING_ENTITY };
    const text = textFor(hass.locale?.language || hass.language);
    if (hass.entities?.[config.entity] && !isDryer(hass, config.entity)) return { error: text.chooseDryer };
    const mapping = entityIds(hass, config);
    const entities = Object.fromEntries(Object.entries(mapping).map(([key, id]) => [key, hass.states[id]]));
    const ids = [config.entity, ...Object.values(mapping).filter(Boolean)];
    const op = raw(operation);
    const connected = !isGone(operation) && raw(entities.connection) !== 'off';
    const power = raw(entities.power);
    const off = ['off', 'standby', 'mains_off', 'mainsoff'].includes(power);
    const message = raw(entities.message);
    const progress = numberOf(entities.progress);
    // Only evidence from this run can complete it. A previous run's 100% can linger while a new one starts.
    const fromRun = (st) => st && Date.parse(st.last_changed) >= Date.parse(operation.last_changed);
    const currentProgress = progress >= 0 && progress <= 100 && (progress < 100 || fromRun(entities.progress));
    const wrinkleRun = connected && !off && op === 'run' && ((progress >= 100 && fromRun(entities.progress))
      || (message === 'drying_process_finished' && fromRun(entities.message)));
    const aborted = isOn(entities.aborted) || message === 'program_aborted';
    const status = !connected ? 'disconnected' : off ? 'off' : wrinkleRun || op === 'finished' ? 'done'
      : aborted && ['inactive', 'ready', 'aborted'].includes(op) ? 'aborted'
      : ({ inactive: 'inactive', ready: 'ready', delayedstart: 'delayed', run: 'drying', pause: 'paused',
        actionrequired: 'actionRequired', error: 'errorState', aborting: 'aborting', aborted: 'aborted' })[op] || 'unknown';
    const issues = connected ? ALERTS.flatMap(([key, icon, warning]) => {
      const signal = key === 'aborted' ? aborted : isOn(entities[key]) || (key === 'lint' && ['clean_lint_filter', 'filter_cleaning_reminder'].includes(message));
      return signal ? [{ name: text[key], icon, warning, st: isOn(entities[key]) ? entities[key] : entities.message }] : [];
    }) : [];
    const problems = bySeverity(issues);
    const cycle = ['run', 'pause', 'actionrequired', 'error', 'aborting', 'delayedstart'].includes(op) && connected && !off;
    const time = duration(entities.remaining);
    const remainingMinutes = time === undefined ? undefined : Math.ceil(time / 60000);
    const timeLeft = ['drying', 'paused'].includes(status) && time !== undefined
      ? time === 0 ? formatNumber(0, hass.locale?.language, { style: 'unit', unit: 'minute' })
        : formatMinutes(remainingMinutes, hass.locale?.language) : '';
    const remainingText = timeLeft ? put(text.left, timeLeft) : '';
    const end = status === 'drying' ? endTime(hass, entities.ends_at, time, entities.remaining) : '';
    const endText = end ? put(text.endsAt, end) : '';
    const program = raw(entities.program);
    // FinishInRelative may include a delay. It is not the selected program's duration.
    const selected = program && entities.program.attributes.options?.includes(program);
    const estimate = status === 'ready' && selected ? duration(entities.estimate) : undefined;
    const finish = status === 'ready' && selected ? duration(entities.finishIn) : undefined;
    const untilFinish = Math.max(estimate || 0, finish || 0);
    const estimateMinutes = estimate > 0 ? Math.max(1, Math.round(estimate / 60000)) : undefined;
    const preview = {
      estimate: estimateMinutes ? formatMinutes(estimateMinutes, hass.locale?.language) : '',
      estimatedEnd: untilFinish > 0 ? clockTime(hass, Date.now() + untilFinish) : '',
    };
    const programState = cycle && raw(entities.active_program) ? entities.active_program : entities.program;
    const programName = raw(programState) ? programLabel(hass, programState, programState.state, config) : '';
    const doorState = raw(entities.door);
    const open = ['open', 'ajar', 'on'].includes(doorState);
    const reload = ['possibleopendoor', 'possiblepauseprogram'].includes(raw(entities.reload));
    // Button entities can be unknown before they have ever been pressed.
    const buttonReady = (key) => connected && !off && !isGone(entities[key]) && entities[key].attributes.readonly !== true;
    const canPrepare = ['ready', 'done', 'aborted'].includes(status) && !cycle && connected && !off
      && !!selected && !open;
    const remoteBlock = !cycle && ['ready', 'done', 'aborted'].includes(status) && mapping.start && (raw(entities.remote) === 'off' ? text.enableRemote
      : raw(entities.remoteStart) === 'off' ? text.enableRemoteStart : '');
    const start = canPrepare && !remoteBlock && buttonReady('start');
    // An unavailable button alone does not tell us why the dryer declined remote start.
    const checkRemote = status === 'ready' && canPrepare && ['closed', 'locked', 'off'].includes(doorState)
      && entities.start?.state === 'unavailable' && !problems.length && !raw(entities.remoteStart);
    const startHint = (canPrepare && remoteBlock) || (checkRemote ? text.checkRemote : '');
    const allowed = { start, pause: status === 'drying' && buttonReady('pause'), resume: status === 'paused' && !open && buttonReady('resume'),
      stop: cycle && op !== 'aborting' && buttonReady('stop') };
    const quick = allowed.pause ? 'pause' : allowed.resume ? 'resume' : undefined;
    const recommended = numberOf(entities.recommendation);
    const unit = entities.recommendation?.attributes.unit_of_measurement;
    const kg = recommended > 0 ? unit === 'g' ? recommended / 1000 : unit === 'kg' ? recommended : undefined : undefined;
    const recommendation = kg === undefined ? '' : formatNumber(kg, hass.locale?.language, { style: 'unit', unit: 'kilogram' });
    const mainStatus = status === 'drying' ? join(remainingText || text.drying, endText)
      : status === 'paused' ? join(text.paused, remainingText) : text[status];
    return {
      hass, config, ids, entities, mapping, operation, connected, off, op, status, text,
      // Dryer rows resolve their entities on each update. Mapping changes need no page rebuild.
      problems, allowed, startHint, remoteBlock, preview, quick, program, programName,
      cycle, wrinkleRun, progress: status === 'done' ? 100 : cycle && op !== 'delayedstart' && currentProgress ? Math.floor(progress) : undefined,
      headerMinutes: status === 'ready' ? estimateMinutes : remainingMinutes,
      timeLeft, end, remainingText, endText, open: connected && !off && open, reload: status === 'drying' && !open && reload, recommendation,
      tileStatus: config.show_problems !== false && problems.length ? problems[0].name : mainStatus,
      color: cssColor(config.color) || COLOR,
      name: config.name ? nameFor(hass, operation, config) : hass.devices?.[hass.entities?.[config.entity]?.device_id]?.name_by_user
        || hass.devices?.[hass.entities?.[config.entity]?.device_id]?.name || text.dryer,
    };
  }
  // Match integration values before applying translated labels or user-defined names.
  // Never infer a load limit from a program name on a different model.
  const WRB247C40_LOADS = {
    cotton: 9, cottoneco: 9, synthetic: 3.5, mix: 3, bedlinens: 3.5, delicates: 2,
    hygiene: 4, sportswear: 1.5, shirtblouses: 1.5, towels: 6, silentdry: 9, wool: 1, timewarm: 3,
  };

  function guideKey(key, value) {
    if (key === 'target') {
      const id = value.toLowerCase().replaceAll(' ', '');
      return ['irondry', 'cupboarddry', 'cupboarddryplus'].includes(id) ? id : undefined;
    }
    const id = value.toLowerCase().replace(/^laundrycare[._]dryer[._]program[._]/, '');
    const family = [...new Set(id.split(/[._]/))].join('_');
    if (family === 'cottoneco_ecocottoneu23') return 'cottoneco';
    if (family === 'outdoor_sportswear') return 'sportswear';
    if (family === 'maintenancecare1_quickcare') return 'quickcare';
    if (family === 'maintenancecare2_depthcare') return 'depthcare';
    if (family === 'bed linens') return 'bedlinens';
    if (family === 'cottons') return 'cotton';
    return ['irondry', 'cupboarddry', 'cupboarddryplus'].includes(family) ? undefined : family;
  }

  function guideEntries(d, key, view) {
    const device = d.hass.devices?.[d.hass.entities?.[d.config.entity]?.device_id];
    const loads = key === 'program' && device?.manufacturer === 'Bosch' && device.model_id === 'WRB247C40';
    return view.options.flatMap(value => {
      const id = guideKey(key, value);
      const description = d.text['guide_' + id];
      if (!description) return [];
      const kg = loads && WRB247C40_LOADS[id];
      return [{
        label: choiceLabel(d.hass, view.st, key, value, d.config), description,
        selected: value === view.value,
        load: kg ? formatNumber(kg, d.hass.locale.language, { style: 'unit', unit: 'kilogram' }) : '',
      }];
    }).sort((a, b) => Number(b.selected) - Number(a.selected));
  }

  // The disclosure is a sibling of the selector and the row's details action.
  // The list is informational only, even when the program can be changed remotely.
  function guidedSetting(dialog, key) {
    const line = new DryerSetting(dialog, key).row;
    const button = el('ha-icon-button', 'guide-toggle');
    const icon = el('ha-icon');
    const root = el('section', 'dryer-guide', { id: key + '-guide', hidden: true });
    button.append(icon);
    button.setAttribute('aria-controls', root.id);
    line.root.querySelector('.content').after(button);
    let entries = [];
    let text;
    const render = () => {
      const open = !root.hidden;
      icon.icon = open ? 'mdi:chevron-up' : 'mdi:information-outline';
      button.setAttribute('aria-expanded', String(open));
      if (!open) return;
      const title = join(button.label, entries.some(entry => entry.load) && text.maxLoad);
      root.replaceChildren(el('div', 'guide-title', { textContent: title }));
      for (const entry of entries) {
        const item = el('div');
        const name = el('div', 'guide-name');
        name.append(el('span', '', { textContent: entry.label }));
        if (entry.selected) name.append(el('span', 'guide-selected', { textContent: text.selectedChoice }));
        if (entry.load) name.append(el('span', 'guide-load', { textContent: entry.load }));
        item.append(name, el('div', '', { textContent: entry.description }));
        root.append(item);
      }
    };
    button.onclick = () => {
      if (!entries.length) return;
      root.hidden = !root.hidden;
      render();
    };
    return [line, { root, update(d) {
      const current = dialog._programPending?.previous ?? d;
      text = current.text;
      const view = setting(current, key);
      entries = line.root.hidden || !view.st ? [] : guideEntries(current, key, view);
      button.hidden = !entries.length;
      button.label = key === 'program' ? text.programGuide : text.targetGuide;
      root.setAttribute('aria-label', button.label);
      if (button.hidden) root.hidden = true;
      render();
    } }];
  }
  const STYLE = `${BASE_STYLE}
    .dryer-quick { width: 68px !important; --color: var(--secondary-text-color); }
    .dryer-quick[hidden], [hidden] { display: none !important; }
    .dryer-main, .dryer-options, .dryer-device { display: flex; flex-direction: column; gap: 12px; }
    .dryer-main .control .control, .dryer-options .control .control { width: 100%; }
    .dryer-main .name, .dryer-options .name, .dryer-device .name { white-space: normal; overflow-wrap: anywhere; }
    .dryer-finish { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; }
    .dryer-finish ha-control-select-menu { --control-select-menu-padding: 4px; }
    ${powerHeadingStyle('dryer')}
    ${HEADER_DURATION_STYLE}
    .guide-toggle { position: relative; flex: none; margin-inline: -8px -6px; color: var(--color);
      --mdc-icon-button-size: 36px; --mdc-icon-size: 20px; }
    .dryer-main .row:has(.guide-toggle:not([hidden])) > .control { width: 45%; }
    .dryer-guide { display: grid; gap: 12px; padding: 2px 0 7px; padding-inline-start: 46px;
      color: var(--secondary-text-color); font-size: 13px; line-height: 18px; overflow-wrap: anywhere; }
    .guide-name { display: flex; align-items: baseline; flex-wrap: wrap; gap: 0 8px; margin-bottom: 2px;
      color: var(--primary-text-color); font-size: 14px; font-weight: 500; line-height: 21px; }
    .guide-selected { color: var(--color); font-size: 12px; font-weight: 400; }
    .guide-load { margin-inline-start: auto; color: var(--color); white-space: nowrap; }
    @media (max-width: 365px) {
      .dryer-guide { padding-inline-start: 0; }
      .dryer-main .row:has(.guide-toggle:not([hidden])) { flex-wrap: wrap; row-gap: 4px; }
      .dryer-main .row:has(.guide-toggle:not([hidden])) > .control { width: 100%; }
    }
    .dryer-cycle { --expansion-panel-summary-padding: 0; --expansion-panel-content-padding: 0; }
    .dryer-cycle ha-tile-icon { --tile-color: var(--color); }
    .dryer-cycle ha-tile-info { margin-inline-start: 10px; min-width: 0; }
    .dryer-cycle .state { white-space: normal; }
    .dryer-cycle-body { display: grid; gap: 12px; padding-top: 12px; }
    .dryer-data { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 18px; }
    .dryer-data .state { white-space: normal; overflow-wrap: anywhere; }
    .dryer-heading.problem h2 { color: var(--status-color); }
    .dryer-heading .indicators { margin-inline-start: auto; display: flex; flex: none; gap: 4px; }
    .dryer-actions { display: flex; gap: 10px; }
    .dryer-actions[slot="footer"] { justify-content: flex-end; flex-wrap: wrap; }
    .dryer-actions ha-control-button { flex: 1; min-width: 0; height: 36px;
      --control-button-background-opacity: .2; }
    .dryer-button-label { display: flex; justify-content: center; align-items: center; gap: 6px;
      font-size: 14px; font-weight: 500; line-height: 18px; color: var(--color); --mdc-icon-size: 18px; }
    [disabled] > .dryer-button-label { color: var(--secondary-text-color); }
    .dryer-value, .dryer-brightness { display: grid; place-items: center; min-height: 36px; box-sizing: border-box;
      border-radius: 12px; padding: 4px 8px; overflow-wrap: anywhere;
      background: color-mix(in srgb, var(--primary-text-color) 7%, transparent); color: var(--secondary-text-color); }
    .dryer-brightness { grid-template-columns: 30px 1fr 30px; gap: 2px; padding: 0 2px; color: var(--primary-text-color); }
    .dryer-brightness ha-icon-button { --mdc-icon-size: 16px; --mdc-icon-button-size: 30px; }
    ha-control-number-buttons { --feature-height: 36px; --control-number-buttons-focus-color: var(--color);
      --control-number-buttons-border-radius: 12px; }
    .dryer-disabled .name { color: var(--secondary-text-color); }
    .dryer-disabled .symbol { --tile-color: var(--secondary-text-color); }
    .dryer-main .state.locked { color: var(--secondary-text-color); }
    .dryer-progress { display: grid; gap: 10px; color: var(--secondary-text-color); font-size: 13px; font-weight: 500; }
    .dryer-progress div { display: flex; justify-content: space-between; gap: 8px; }
    .dryer-progress progress { display: block; width: 100%; height: 6px; border: 0; border-radius: 4px; appearance: none; }
    .dryer-progress progress::-webkit-progress-bar { background: color-mix(in srgb, var(--color) 22%, transparent); border-radius: 4px; }
    .dryer-progress progress::-webkit-progress-value { background: var(--color); border-radius: 4px; }
    @media (max-width: 360px) {
      ha-control-select-menu { --control-select-menu-padding: 6px 5px; }
      .row > .control:has(ha-control-select-menu) { width: 56%; }
    }
    .dryer-energy { --ha-card-border-width: 0; --ha-card-box-shadow: none; --ha-card-background: transparent; }
  `;
  const EDITOR_STYLE = `${EDITOR_BASE_STYLE}
    .programs { gap: 12px; }
    .programs > div { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: 6px; }
    .programs ha-icon-button[aria-pressed="true"]:not([disabled]) ha-icon { color: var(--primary-color); }
    .programs > span { color: var(--secondary-text-color); font-size: 13px; }
  `;
  const ROW_ICONS = {
    program: 'mdi:tshirt-crew-outline', target: 'mdi:hanger', gentle: 'mdi:thermometer-low', half: 'mdi:circle-half-full',
    finishIn: 'mdi:clock-end', speed: 'mdi:fast-forward-outline', wrinkle: 'mdi:iron-outline', child: 'mdi:lock-outline',
    iron: 'mdi:iron-outline', cupboard: 'mdi:hanger', cupboardPlus: 'mdi:hanger',
    endSignal: 'mdi:volume-high', keySignal: 'mdi:volume-medium', brightness: 'mdi:brightness-6', power: 'mdi:power',
  };
  const SWITCH_ICONS = {
    gentle: ['mdi:thermometer-low', 'mdi:thermometer'], half: ['mdi:circle-half-full', 'mdi:circle-outline'],
    speed: ['mdi:fast-forward', 'mdi:fast-forward-outline'], child: ['mdi:lock-outline', 'mdi:lock-open-outline'],
    power: ['mdi:power', 'mdi:power-off'], wrinkle: ['mdi:iron', 'mdi:iron-outline'], endSignal: ['mdi:volume-high', 'mdi:volume-off'],
  };
  const STATUS_ICONS = { drying: 'mdi:timer-outline', paused: 'mdi:pause', done: 'mdi:check', off: 'mdi:power-off',
    delayed: 'mdi:clock-outline', disconnected: 'mdi:wifi-off', aborting: 'mdi:stop', aborted: 'mdi:stop-circle-outline',
    actionRequired: 'mdi:alert-outline', errorState: 'mdi:alert-circle-outline' };

  const divider = () => ({ root: el('hr') });
  const DEVICE_ROWS = ['connection', 'door', 'phase', 'remote', 'remoteStart', 'wifi', 'ip', 'completed', 'last_load', 'energy'];
  const showData = (d, key) => key === 'connection' || key === 'energy' ? !!d.entities[key]
    : !!raw(d.entities[key]) && !(key === 'phase' && (!d.cycle || raw(d.entities.phase) === 'nophase'));
  const PROGRAM_SETTINGS = [...MAIN_SETTINGS, ...FINE, 'wrinkle', 'finishIn', 'estimate'];
  // Ignore timestamps and unrelated state updates while waiting for a program's settings.
  const optionSnapshot = (d) => JSON.stringify(PROGRAM_SETTINGS.slice(1).map((key) => {
    const st = d.entities[key];
    return [st?.state, st?.attributes.readonly, st?.attributes.options];
  }));
  const controlKey = (d, key, view) => JSON.stringify([view.st?.entity_id, view.writable, view.domain, view.options,
    PROGRAM_SETTINGS.includes(key) ? d.program : undefined,
    key === 'finishIn' ? [view.st?.attributes.min, view.st?.attributes.max, view.st?.attributes.step, durationUnit(view.st)] : undefined,
    key === 'program' ? d.operation.last_changed : undefined]);

  // Split minute-based ranges into two short menus instead of up to 1,441 entries.
  function finishRange(st) {
    const unit = durationUnit(st) / 60000;
    const { min, max, step } = st.attributes;
    const range = [min, max, step, numberOf(st)].map((n) => n * unit);
    if (!range.every(Number.isInteger) || range[0] < 0 || range[1] > 7 * 1440 || range[2] < 1) return;
    return { min: range[0], max: range[1], step: range[2], unit };
  }

  class FinishMenus extends Control {
    constructor(change) {
      super(change);
      this.node = this.root;
      this.root.classList.add('dryer-finish');
      // Both menus share one pending value, even before the dryer echoes the hour.
      const select = (value) => this.choose(Number(value) / this.unit);
      this.hours = new Menu(select);
      this.minutes = new Menu(select);
      this.hours.node.showArrow = this.minutes.node.showArrow = false;
      this.root.append(this.hours.root, this.minutes.root);
    }

    show(value, { st, name, hass }) {
      const { min, max, step, unit } = finishRange(st);
      const current = Math.round(value * unit);
      this.unit = unit;
      const hour = (n) => Math.floor(n / 60);
      const groups = new Map();
      for (let n = min; n <= max; n += step) {
        if (!groups.has(hour(n))) groups.set(hour(n), []);
        groups.get(hour(n)).push(n);
      }
      const show = (menu, values, field, part) => {
        menu.held = undefined;
        menu.update({ name, value: String(current), options: values.map((n) => ({
          value: String(n), label: formatNumber(part(n), hass.locale?.language, { style: 'unit', unit: field, unitDisplay: 'narrow' }),
        })) });
      };
      // Pick the first valid minute of a new hour, so nine hours means 9:00.
      show(this.hours, Array.from(groups, ([h, values]) => h === hour(current) ? current : values[0]), 'hour', hour);
      show(this.minutes, groups.get(hour(current)) || [], 'minute', (n) => n % 60);
    }
  }

  // Keep the native control in place on ordinary updates. A change to its choices invalidates an open menu.
  class DryerSetting {
    constructor(dialog, key) {
      this.dialog = dialog;
      this.key = key;
      this.root = el('div', 'control');
      this.placeholder = el('div', 'dryer-value');
      this.row = dialog._row({ control: this, onInfo: { tap: () => dialog.details(key) } }, (d) => ({
        name: d.text[key], icon: ROW_ICONS[key], entity: d.entities[key], hidden: !d.mapping[key] || (key === 'power' && domainOf(d.mapping[key]) === 'switch') || (key === 'finishIn' && d.status !== 'ready'), control: { d },
      }));
    }

    update({ d, name }) {
      const key = this.key;
      // Keep controls in place while the dryer reports the new program in several updates.
      this.root.inert = this.dialog.pendingProgram(key);
      if (this.root.inert) d = this.dialog._programPending.previous;
      const view = setting(d, key);
      const signature = controlKey(d, key, view);
      const canUse = view.writable;
      this.root.setAttribute('aria-disabled', String(!canUse || this.root.inert));
      this.row.root.classList.toggle('dryer-disabled', !canUse && OPTIONS.includes(key));
      const underLabel = ['program', 'target'].includes(key) && !canUse && !!view.label;
      this.row.row.state.classList.toggle('locked', underLabel);
      if (underLabel) this.row.row.say(view.label);
      else if (this.row.row.said !== undefined) this.row.row.say(undefined);
      this.row.row.state.hidden = !underLabel;
      this.root.style.visibility = underLabel ? 'hidden' : '';
      const mode = view.domain === 'switch' ? 'switch'
        : canUse && key === 'finishIn' && finishRange(view.st) ? 'finish'
        : canUse && view.domain === 'number' ? 'number'
        : canUse && view.domain === 'select' ? key === 'brightness' ? 'brightness' : 'select'
        : 'label';
      const identity = JSON.stringify([signature, mode]);
      if (identity !== this.identity) {
        this.identity = identity;
        clearTimeout(this.control?.timer);
        const token = this.token = Symbol();
        const change = (value) => {
          if (this.token !== token) return;
          // The program request owns the displayed selection, including cancellation and failure.
          if (key === 'program') this.control.held = undefined;
          this.dialog.change(key, value, signature);
        };
        this.control = undefined;
        if (mode === 'switch') this.control = new Switch(change, ...SWITCH_ICONS[key]);
        if (mode === 'finish') this.control = new FinishMenus(change);
        if (mode === 'number') this.control = new Stepper(change);
        if (mode === 'select') this.control = new Menu(change);
        if (mode === 'brightness') this.control = this.brightnessButtons(change);
        this.root.replaceChildren(this.control?.root || this.placeholder);
      }
      if (!this.control) {
        this.placeholder.textContent = view.label || '—';
        this.placeholder.title = view.readonly && view.label ? d.text.locked : d.text.unavailable;
        return;
      }
      if (mode === 'switch') {
        // An unavailable switch keeps its footprint. Its position is only meaningful with a reported value.
        const known = ['on', 'off'].includes(view.value);
        this.control.update({ name: known ? name : join(name, d.text.unavailable), color: d.color,
          gone: !canUse, value: view.value === 'on' });
        return;
      }
      const st = view.st;
      const options = view.options.map((value) => ({ value, label: choiceLabel(d.hass, st, key, value, d.config) }));
      if (key === 'program') {
        for (const option of options) {
          if (d.config.programs?.[option.value]?.favorite) option.icon = 'mdi:star';
        }
        // Keep the integration's order within each group and the original IDs for commands.
        options.sort((a, b) => Number(!!b.icon) - Number(!!a.icon));
        this.programDivider(options.findIndex(option => !option.icon));
      }
      this.control.update({
        st, name, hass: d.hass, color: d.color, gone: !canUse,
        value: mode === 'number' || mode === 'finish' ? numberOf(st)
          : key === 'program' ? this.dialog._programPending?.value ?? view.value : view.value,
        min: st.attributes.min, max: st.attributes.max, step: st.attributes.step,
        digits: String(st.attributes.step).split('.')[1]?.length || 0, unit: st.attributes.unit_of_measurement,
        options,
      });
      if (mode === 'select') {
        this.control.node.title = view.label || '';
        if (!view.options.includes(view.value)) {
          this.control.node.hideLabel = false;
          this.control.node.label = view.label || '—';
        } else this.control.node.hideLabel = true;
      }
    }

    // The native menu has no divider option. A border adds no selectable item.
    programDivider(index) {
      const menu = this.control.node;
      if (menu === this.dividedMenu && index === this.dividerIndex) return;
      this.dividedMenu = menu;
      this.dividerIndex = index;
      this.divider?.remove();
      if (index <= 0) return;
      this.divider = el('style', '', { textContent:
        'ha-dropdown-item:nth-of-type(' + (index + 1) + ') { border-top: 1px solid var(--divider-color); }' });
      const style = this.divider;
      menu.updateComplete.then(() => {
        if (style === this.divider) menu.shadowRoot.append(style);
      });
    }

    brightnessButtons(change) {
      const root = el('div', 'dryer-brightness');
      const value = el('span');
      let choices = [], index = -1;
      const button = (direction, icon) => {
        const node = el('ha-icon-button', '', { onclick: () => {
          if (!node.disabled && choices[index + direction]) change(choices[index + direction].value);
        } });
        node.append(el('ha-icon', '', { icon }));
        return node;
      };
      const minus = button(-1, 'mdi:minus');
      const plus = button(1, 'mdi:plus');
      root.append(minus, value, plus);
      return { root, update: (v) => {
        const text = textFor(v.hass.locale?.language);
        choices = v.options;
        index = choices.findIndex((option) => option.value === v.value);
        value.textContent = choices[index]?.label || '—';
        minus.label = text.lowerBrightness;
        plus.label = text.raiseBrightness;
        minus.disabled = v.gone || index <= 0;
        plus.disabled = v.gone || index < 0 || index >= choices.length - 1;
      } };
    }
  }

  class DryerDialog extends PagesDialog {
    _pages(d) {
      const settings = OPTIONS.some((key) => d.mapping[key]) && [this._optionsPage, d.text.settings];
      return { settings, options: settings,
        device: [this._devicePage, d.text.device] };
    }

    // The operation sensor can disappear while the dialog is still open.
    refresh() {
      const d = this.readCurrent();
      if (d.error) {
        if (this._dialog?.open) this.closeDialog();
        return;
      }
      if (!d.connected || d.off) this.clearProgram();
      else if (!this._programPending && d.program && this._d.program && d.program !== this._d.program) {
        this.beginProgram(d.program);
      }
      const pending = this._programPending;
      if (pending) {
        const options = optionSnapshot(d);
        if (pending.program !== d.program || pending.options !== options) {
          pending.program = d.program;
          pending.options = options;
          clearTimeout(pending.quiet);
          // The program name can arrive a second before the first option update.
          // A missing estimate between reports is not a settled selection.
          const waiting = d.status === 'ready' && Object.keys(pending.previous.preview)
            .some((key) => pending.previous.preview[key] && !d.preview[key]);
          if (d.program === pending.value && !waiting) {
            const quiet = options === pending.initial ? 1200 : 450;
            pending.quiet = setTimeout(() => this.finishProgram(pending), quiet);
          }
        }
      }
      this._update(d);
    }

    readCurrent() { return this.params.tile.read(this._hass, this.params.config); }
    pendingProgram(key) { return !!this._programPending && PROGRAM_SETTINGS.includes(key); }

    beginProgram(value) {
      const pending = this._programPending = { value, previous: this._d, initial: optionSnapshot(this._d) };
      // Recover even when the device never echoes the requested program.
      pending.timeout = setTimeout(() => this.finishProgram(pending), 4000);
      return pending;
    }

    clearProgram() {
      clearTimeout(this._programPending?.quiet);
      clearTimeout(this._programPending?.timeout);
      this._programPending = undefined;
    }

    finishProgram(pending) {
      if (pending !== this._programPending) return;
      this.clearProgram();
      if (this.isConnected) this.refresh();
    }

    disconnectedCallback() {
      this.clearProgram();
      clearTimeout(this._clock);
      super.disconnectedCallback();
    }

    details(key) {
      const id = this.readCurrent().entities?.[key]?.entity_id;
      if (id) this._openDetails(id);
    }

    async send(domain, action, data) {
      if (!this.isConnected) return;
      this.dispatchEvent(new CustomEvent('haptic', { detail: 'light', bubbles: true, composed: true }));
      try { await this._hass.callService(domain, action, data); return true; }
      catch (error) {
        this.dispatchEvent(new CustomEvent('hass-notification', { detail: { message: error.message || this._d.text.commandFailed }, bubbles: true, composed: true }));
      }
    }

    change(key, value, signature, confirmed = false) {
      const d = this.readCurrent();
      if (d.error || this.pendingProgram(key)) return;
      const view = setting(d, key);
      if (!view.writable || controlKey(d, key, view) !== signature) return;
      if (key === 'power') {
        if (!isKnown(d.operation)) return;
        if (d.cycle && !confirmed && (value === false || ['off', 'standby', 'mains_off', 'mainsoff'].includes(value))) {
          const cycle = d.operation.last_changed;
          this.confirm(d.text.power, d.text.powerOffCycle, () => {
            if (this.readCurrent().operation?.last_changed === cycle) this.change(key, value, signature, true);
          });
          return;
        }
      }
      const data = { entity_id: view.st.entity_id };
      if (view.domain === 'switch' && typeof value === 'boolean' && value !== (view.value === 'on')) {
        this.send('switch', value ? 'turn_on' : 'turn_off', data);
      }
      if (view.domain === 'number' && Number.isFinite(value) && value >= view.st.attributes.min && value <= view.st.attributes.max) {
        const { min, step } = view.st.attributes;
        const steps = (value - min) / step;
        if (Math.abs(steps - Math.round(steps)) > 1e-6 || value === numberOf(view.st)) return;
        this.send('number', 'set_value', { ...data, value });
      }
      if (view.domain === 'select' && view.options.includes(value) && value !== view.value) {
        if (key !== 'program') this.send('select', 'select_option', { ...data, option: value });
        else if (d.config.confirm_program_change === true && !confirmed) this.confirm(d.text.changeProgram, join(choiceLabel(d.hass, view.st, key, value, d.config), d.text.programMayStart),
          () => this.change(key, value, signature, true));
        else {
          const pending = this.beginProgram(value);
          this.refresh();
          this.send('select', 'select_option', { ...data, option: value }).then((sent) => {
            if (!sent) this.finishProgram(pending);
          });
        }
      }
    }

    press(key, confirmed = false, previous) {
      const d = this.readCurrent();
      if (!d.allowed?.[key] || this._pressing || (key === 'start' && this._programPending)) return;
      const current = [d.entities[key].entity_id, d.operation.last_changed, d.program,
        key === 'start' ? raw(d.entities.finishIn) : undefined];
      if (previous && current.some((value, i) => value !== previous[i])) return;
      if (!confirmed && ['start', 'stop'].includes(key)) {
        this.confirm(d.text[key], key === 'start' ? d.text.confirmStart : d.text.confirmStop, () => this.press(key, true, current));
        return;
      }
      this._pressing = true;
      this.refresh();
      this.send('button', 'press', { entity_id: current[0] }).finally(() => {
        this._pressing = false;
        if (this.isConnected) this.refresh();
      });
    }

    confirm(title, message, accept) {
      const { text } = this._d;
      if (this._confirmation) return;
      const dialog = this._confirmation = el('ha-dialog', '', {
        type: 'alert', width: 'small', open: true, headerTitle: title, preventScrimClose: true,
      });
      const actions = el('div', 'dryer-actions', { slot: 'footer' });
      const cancel = el('ha-button', '', { appearance: 'plain', textContent: text.cancel, onclick: () => { dialog.open = false; } });
      cancel.setAttribute('autofocus', '');
      actions.append(cancel, el('ha-button', '', { textContent: text.confirm, onclick: () => {
        if (!dialog.open || !this._dialog.open) return;
        dialog.open = false;
        accept();
      } }));
      dialog.append(el('div', '', { textContent: message }), actions);
      dialog.addEventListener('closed', () => {
        dialog.remove();
        this._confirmation = undefined;
      }, { once: true });
      this.shadowRoot.append(dialog);
    }

    heading() {
      const root = el('div', 'dryer-heading');
      const icon = el('ha-icon', 'status-icon');
      const title = el('h2');
      const subtitle = el('p');
      const labels = el('div', 'dryer-labels');
      const preview = el('div', 'dryer-estimate');
      const estimates = ['estimate', 'estimatedEnd'].map((key) => {
        const part = el('div');
        const label = el('span');
        const value = el('strong');
        part.append(label, value);
        preview.append(part);
        return { key, part, label, value };
      });
      labels.append(title, subtitle);
      const indicators = el('div', 'indicators');
      const indicator = (symbol) => {
        const node = el('ha-icon', '', { icon: symbol });
        node.setAttribute('role', 'img');
        return node;
      };
      const door = indicator('mdi:door-open');
      const reload = indicator('mdi:tshirt-crew-outline');
      const add = el('ha-icon', '', { icon: 'mdi:plus', ariaHidden: 'true' });
      add.style.cssText = 'position:absolute;inset-inline-end:-5px;top:-5px;--mdc-icon-size:13px';
      const shirt = el('span');
      shirt.style.position = 'relative';
      shirt.append(reload, add);
      indicators.append(door, shirt);
      const summary = el('div');
      summary.append(icon, labels, indicators);
      const power = powerHeading(root, summary, preview, () => {
        const d = this.readCurrent();
        if (d.error) return;
        const view = setting(d, 'power');
        if (view.domain === 'switch') this.change('power', d.off, controlKey(d, 'power', view));
      });
      return { root, update: (d) => {
        const { text, status } = d;
        const view = setting(d, 'power');
        power(text.power, view.writable && isKnown(d.operation), view.domain === 'switch');
        const problem = d.problems[0];
        const program = this._programPending?.previous ?? d;
        root.style.setProperty('--status-color', problem ? problemColor(problem) : d.off || !d.connected ? OFF : d.color);
        root.classList.toggle('problem', !!problem);
        icon.icon = problem?.icon || STATUS_ICONS[status] || 'mdi:tumble-dryer';
        title.textContent = problem?.name || text[status];
        subtitle.textContent = problem ? (status === 'errorState' ? text.dryingStopped : text[status])
          : status === 'ready' ? join(program.programName, program.recommendation.replaceAll(' ', '\u00a0'))
          : status === 'drying' ? d.programName
          : status === 'paused' ? text.onHold
          : d.wrinkleRun ? text.drumTurns : '';
        const running = status === 'drying' || status === 'paused';
        const readings = status === 'ready' ? program.preview : running ? { estimate: d.timeLeft, estimatedEnd: d.end } : {};
        for (const { key, part, label, value } of estimates) {
          const shown = !problem && readings[key];
          part.hidden = !shown;
          const caption = key === 'estimatedEnd' ? text.shortEnd : running ? text.shortRemaining : text.shortDuration;
          label.textContent = shown ? caption + ' ' : '';
          if (shown && key === 'estimate') {
            const minutes = (running ? d : program).headerMinutes;
            value.replaceChildren(headerDuration(minutes, shown, d.hass.locale.language));
          } else value.textContent = shown || '';
        }
        preview.hidden = estimates.every(({ part }) => part.hidden);
        clearTimeout(this._clock);
        if (status === 'ready' && !preview.hidden) this._clock = setTimeout(() => this.refresh(), 60000 - Date.now() % 60000);
        subtitle.hidden = !subtitle.textContent;
        indicators.hidden = !d.open && !d.reload;
        door.hidden = !d.open;
        door.title = text.doorOpened;
        door.setAttribute('aria-label', text.doorOpened);
        shirt.hidden = !d.reload;
        reload.title = text.reload;
        reload.setAttribute('aria-label', text.reload);
      } };
    }

    actions() {
      const root = el('div', 'dryer-actions');
      const buttons = Object.fromEntries(Object.entries(ACTION_ICONS).map(([key, icon]) => {
        const label = el('span', 'dryer-button-label');
        const text = el('span');
        label.append(el('ha-icon', '', { icon }), text);
        const button = el('ha-control-button', '', { onclick: () => this.press(key) });
        button.append(label);
        root.append(button);
        return [key, { button, text }];
      }));
      return { root, update: (d) => {
        const shown = d.status === 'ready' || (['done', 'aborted'].includes(d.status) && !d.cycle) ? ['start']
          : d.status === 'drying' ? ['pause', 'stop'] : d.status === 'paused' ? ['resume', 'stop']
          : ['actionRequired', 'errorState'].includes(d.status) ? ['resume', 'stop']
          : d.cycle && d.op !== 'aborting' ? ['stop'] : [];
        root.hidden = true;
        for (const [key, { button, text }] of Object.entries(buttons)) {
          button.hidden = (key === 'start' && !!d.remoteBlock) || !shown.includes(key) || (!d.mapping[key] && key !== 'start')
            || (key === 'stop' && ['actionRequired', 'errorState'].includes(d.status) && !d.allowed.stop);
          button.inert = key === 'start' && !!this._programPending;
          const allowed = button.inert ? this._programPending.previous.allowed : d.allowed;
          button.disabled = !allowed[key] || this._pressing;
          text.textContent = button.disabled && key === 'start' && (!d.startHint || d.startHint === d.text.checkRemote) ? d.text.startUnavailable
            : button.disabled && key === 'resume' && d.status !== 'paused' ? d.text.resumeUnavailable : d.text[key];
          button.label = text.textContent;
          button.ariaLabel = text.textContent;
          if (!button.hidden) root.hidden = false;
        }
      } };
    }

    settingRows(keys) { return keys.map((key) => new DryerSetting(this, key).row); }

    cycleSettings() {
      // As in the Hue card, the heading editor loads this panel on newer dashboards.
      if (!customElements.get('ha-expansion-panel')) {
        window.loadCardHelpers().then(({ createCardElement }) => createCardElement({ type: 'heading' }).constructor.getConfigElement()).catch(() => {});
      }
      const root = el('ha-expansion-panel', 'dryer-cycle');
      const icon = el('ha-tile-icon', '', { slot: 'leading-icon' });
      icon.append(el('ha-icon', '', { slot: 'icon', icon: 'mdi:tune-variant' }));
      const header = el('ha-tile-info', '', { slot: 'header' });
      const name = el('span', 'name', { slot: 'primary' });
      const summary = el('span', 'state', { slot: 'secondary' });
      header.append(name, summary);
      const rows = this.settingRows([...CYCLE_SWITCHES, 'finishIn']);
      const body = this.group('dryer-cycle-body', [...rows, this.programNotice(CYCLE_SWITCHES)]).rows[0];
      root.append(icon, header, body.root);
      return { root, update: (current) => {
        body.update(current);
        root.hidden = rows.every(({ root }) => root.hidden);
        const d = this._programPending?.previous ?? current;
        name.textContent = d.text.cycleSettings;
        const active = CYCLE_SWITCHES.filter((key) => d.mapping[key] && isOn(d.entities[key])).map((key) => d.text[key]);
        const finish = d.status === 'ready' && duration(d.entities.finishIn);
        if (finish > 0) active.push(d.text.finishIn + ' ' + formatMinutes(Math.round(finish / 60000), d.hass.locale?.language));
        summary.textContent = join(...active);
        summary.hidden = !active.length;
      } };
    }

    programNotice(keys) {
      const root = el('ha-alert', '', { alertType: 'info', hidden: true });
      root.setAttribute('role', 'status');
      return { root, update: (current) => {
        const d = this._programPending?.previous ?? current;
        // A running cycle or a lost connection can lock settings independently of the program.
        const names = d.connected && !d.off && !d.cycle && d.program
          ? keys.filter((key) => d.mapping[key] && !setting(d, key).writable)
            .map((key) => d.text[key]) : [];
        const message = names.length ? put(d.text.programUnavailable, new Intl.ListFormat(d.hass.locale?.language).format(names)) : '';
        if (root.textContent !== message) root.textContent = message;
        root.hidden = !message;
      } };
    }

    progress() {
      const root = el('div', 'dryer-progress');
      const label = el('span');
      const number = el('span');
      const graph = el('progress', '', { max: 100 });
      const caption = el('div');
      caption.append(label, number);
      root.append(el('hr'), caption, graph);
      return { root, update: (d) => {
        root.hidden = d.progress === undefined;
        if (root.hidden) return;
        label.textContent = d.text.progress;
        number.textContent = formatNumber(d.progress / 100, d.hass.locale?.language, { style: 'percent' });
        graph.value = d.progress;
        graph.setAttribute('aria-label', d.text.progress);
      } };
    }

    group(className, rows) {
      const root = el('div', className);
      root.append(...rows.map((entry) => entry.root));
      return { rows: [{ root, update: (d) => {
        root.style.setProperty('--color', d.color);
        for (const entry of rows) entry.update?.(d);
      } }] };
    }

    startNotice() {
      const root = el('ha-alert', '', { alertType: 'info', hidden: true });
      root.setAttribute('role', 'status');
      return { root, update: (d) => {
        const message = (this._programPending?.previous ?? d).startHint || '';
        if (root.textContent !== message) root.textContent = message;
        root.hidden = !message;
      } };
    }

    _mainPage(d) {
      const rows = [
        this.heading(), this.actions(), this.startNotice(), ...this._problemRows(ALERTS.length - 1).map((entry) => ({
          root: entry.root, update: (next) => entry.update({ ...next, problems: next.problems.slice(1).map((p) => ({ ...p, st: p.st || next.operation })) }),
        })),
        divider(), ...guidedSetting(this, 'program'), ...guidedSetting(this, 'target'), this.programNotice(['target']), this.cycleSettings(), divider(),
        this._link(d.text.settings, this._optionsPage.bind(this), (info) => {
          const wrinkle = setting(this._programPending?.previous ?? info, 'wrinkle').label;
          return { name: info.text.settings, icon: 'mdi:cog', hidden: !OPTIONS.some((key) => info.mapping[key]),
            state: wrinkle ? join(info.text.wrinkle, wrinkle) : '' };
        }),
        this._link(d.text.device, this._devicePage.bind(this), (info) => ({
          name: info.text.device, hidden: !info.problems.length && !DEVICE_ROWS.some((key) => showData(info, key)),
          icon: 'mdi:information-outline',
          state: raw(info.entities.last_load) ? join(info.text.lastLoad, info.hass.formatEntityState(info.entities.last_load)) : '',
        })),
        ...this.settingRows(['power']), this.progress(),
      ];
      return this.group('dryer-main', rows);
    }

    section(keys, label) {
      const title = el('h3');
      const rule = el('hr');
      return { update: (d) => {
        const show = keys.some((key) => d.mapping[key]);
        title.textContent = d.text[label];
        title.hidden = rule.hidden = !show;
      }, title, rule };
    }

    _optionsPage() {
      const fine = this.section(FINE, 'fine');
      const soundKeys = ['endSignal', 'keySignal', 'brightness'];
      const sound = this.section(soundKeys, 'soundDisplay');
      return this.group('dryer-options', [
        ...this.settingRows(['wrinkle', 'child']),
        { root: fine.rule }, { root: fine.title, update: fine.update }, ...this.settingRows(FINE),
        { root: sound.rule }, { root: sound.title, update: sound.update }, ...this.settingRows(soundKeys),
      ]);
    }

    _devicePage() {
      const dataRow = (key) => this._row({ onInfo: { tap: () => this.details(key) } }, (d) => ({
        name: d.text[ENTITY_LABELS[key] || key], icon: { last_load: 'mdi:lightning-bolt', energy: 'mdi:counter', ip: 'mdi:ip-network-outline' }[key],
        entity: d.entities[key], hidden: !showData(d, key),
        state: key === 'connection' && raw(d.entities[key]) ? (isOn(d.entities[key]) ? d.text.connected : d.text.disconnected)
          : d.entities[key] ? d.hass.formatEntityState(d.entities[key]) : '',
      }));
      const data = this.group('dryer-data', DEVICE_ROWS.map(dataRow)).rows[0];
      const graph = el('div', 'dryer-energy');
      const heading = el('h3');
      const body = el('div');
      graph.append(el('hr'), heading, body);
      let shown;
      return this.group('dryer-device', [
        ...this._problemRows(ALERTS.length), data,
        { root: graph, update: (d) => {
          const energy = d.entities.energy;
          const id = energy?.entity_id;
          graph.hidden = !d.hass.config.components.includes('recorder') || !id || !['total', 'total_increasing'].includes(energy.attributes.state_class);
          if (graph.hidden) return;
          heading.textContent = d.text.dailyEnergy;
          if (shown?.id !== id) {
            shown = { id };
            const request = shown;
            window.loadCardHelpers().then((helpers) => {
              if (shown !== request || !graph.isConnected) return;
              request.card = helpers.createCardElement({ type: 'statistics-graph', entities: [id],
                chart_type: 'bar', stat_types: ['change'], period: 'day', days_to_show: 14, hide_legend: true });
              request.card.hass = this._hass;
              body.replaceChildren(request.card);
            }).catch(() => { if (shown === request) shown = undefined; });
          }
          if (shown.card) shown.card.hass = d.hass;
        } },
      ]);
    }
  }

  const FEATURE = 'custom:dryer-tile-cycle';
  const DEFAULT_FEATURE = { type: FEATURE };
  const FEATURES = [FEATURE];
  const STATE_CONTENT = { status: 'status', program: 'program', time_left: 'remaining', ends_at: 'endTime', state: 'state', last_changed: 'lastChanged', last_updated: 'lastUpdated' };

  function stateContent(d, config) {
    const content = {
      status: d.tileStatus, program: d.programName, time_left: d.remainingText, ends_at: d.endText,
      state: { content: 'state' }, last_changed: { content: 'last_changed' }, last_updated: { content: 'last_updated' },
    };
    return [config.state_content ?? 'status'].flat().map((key) => content[key]).filter(Boolean);
  }

  class DryerCycleFeature extends HTMLElement {
    static getStubConfig() { return { type: FEATURE }; }

    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
      this.button = el('ha-control-button', '', { hidden: true });
      this.icon = el('ha-icon');
      const label = el('span', 'quick-icon');
      label.append(this.icon);
      this.button.append(label);
      this.button.addEventListener('click', () => {
        if (!this.isConnected || this.sending || !this.hass) return;
        const d = readDryer(this.hass, this.context || {});
        if (d.quick !== this.action || !d.quick) return;
        this.sending = true;
        this.hass.callService('button', 'press', { entity_id: d.entities[d.quick].entity_id }).catch(() => {}).finally(() => { this.sending = false; });
      });
      this.shadowRoot.append(el('style', '', { textContent: `${STYLE} :host { display: block; }
        .quick-icon { display: grid; place-items: center; color: var(--secondary-text-color); --mdc-icon-size: 20px; }` }), this.button);
    }

    setConfig() {}

    set context(context) { this._context = { ...context?.dryer, entity: context?.entity_id }; this.update(); }
    get context() { return this._context; }
    set hass(hass) { this._hass = hass; this.update(); }
    get hass() { return this._hass; }

    update() {
      if (!this.hass || !this.context?.entity) return;
      loadControls(this.context.entity, DryerTile.controls);
      const d = readDryer(this.hass, this.context);
      this.action = d.quick;
      this.button.hidden = !this.action;
      this.button.disabled = !this.action;
      if (this.action) {
        this.icon.icon = ACTION_ICONS[this.action];
        this.button.label = d.text[this.action];
        this.button.ariaLabel = d.text[this.action];
      }
    }
  }

  class DryerTile extends WithDeepLink(BaseTile) {
    static domain = 'sensor';
    static example = 'the operation state of a local dryer';
    static controls = ['toggle', 'select-options', 'numeric-input'];

    static getConfigElement() { return el('dryer-tile-editor'); }
    static getStubConfig(hass) { return { entity: dryerEntities(hass)[0] || '' }; }

    _read(hass, config) { return readDryer(hass, config); }
    _look(d) { return { entity: d.operation, icon: this._config.icon || 'mdi:tumble-dryer', color: d.off || !d.connected ? OFF : d.color }; }

    getGridOptions() { return { ...super.getGridOptions(), columns: 12 }; }

    _featureList(features, position, columns) {
      const list = super._featureList(features, position, columns);
      list.context = { ...list.context, dryer: this._config };
      list.classList.toggle('dryer-quick', position === 'inline' && features[0]?.type === FEATURE);
      return list;
    }

    refresh() {
      super.refresh();
      if (this._inline?.classList.contains('dryer-quick')) this._inline.hidden = !this.data.quick;
    }
  }

  class DryerTileEditor extends TileEditor {
    _sections() {
      this._selectorKey = this._programKey = undefined;
      const text = this._text;
      this._labels = fieldTexts(text, { drying_targets: text.targets, target_settings: text.target,
        wrinkle_durations: text.durations, wrinkle_settings: text.wrinkle, confirm_program_change: text.confirmProgramChange, dryer_entities: text.entities,
        ...Object.fromEntries(Object.keys(ENTITY_KEYS).map((key) => [key, key === 'estimate' ? put(text.estimate, '').trim() : text[key] || text[ENTITY_LABELS[key]]])) },
        { drying_targets: text.targetHint, wrinkle_durations: text.durationHint, confirm_program_change: text.programMayStart, dryer_entities: text.entitiesHint });
      this._entityField = { name: 'entity', selector: { entity: { include_entities: dryerEntities(this._hass) } }, required: true };
      this._overrideFields = Object.keys(ENTITY_KEYS).map((name) => ({ name, selector: { entity: { filter: { domain: domainsFor(name) } } } }));
      this._overrides = section('dryer_entities', 'mdi:tumble-dryer', this._overrideFields);
      const interactions = interactionsSection();
      interactions.schema.unshift({ name: 'confirm_program_change', selector: { boolean: {} } });
      this._programPanel = el('ha-expansion-panel', '', { outlined: true, header: text.programs });
      this._programList = el('div', 'content programs');
      this._programPanel.append(el('ha-icon', '', { slot: 'leading-icon', icon: 'mdi:tshirt-crew-outline' }), this._programList);
      this._forms = [this._form([this._entityField, contentSection(text)]), this._form([this._overrides]), this._form([interactions])];
      return [this._forms[0], this._programPanel, ...this._forms.slice(1)];
    }

    _changeProgram(id, changes) {
      const programs = { ...this._config.programs };
      const entry = { ...programs[id], ...changes };
      if (!entry.name?.trim()) delete entry.name;
      if (!entry.favorite) delete entry.favorite;
      if (entry.enabled !== false) delete entry.enabled;
      if (Object.keys(entry).length) programs[id] = entry;
      else delete programs[id];
      const config = { ...this._config, programs };
      if (!Object.keys(programs).length) delete config.programs;
      this._change(config);
    }

    _fillPrograms(st) {
      const ids = st?.attributes.options || [];
      this._programPanel.hidden = !ids.length;
      const key = JSON.stringify([st?.entity_id, ids, this._hass.language]);
      if (this._programKey !== key) {
        this._programKey = key;
        this._programList.replaceChildren(el('span', '', { textContent: this._text.programHint }));
        this._programFields = ids.map((id) => {
          const label = programLabel(this._hass, st, id);
          const field = this._form([{ name: 'name', selector: { text: {} } }], ({ name }) => this._changeProgram(id, { name }));
          field.computeLabel = () => label;
          const toggle = el('ha-switch', '', { ariaLabel: label });
          toggle.addEventListener('change', () => this._changeProgram(id, { enabled: toggle.checked }));
          const row = el('div');
          const star = el('ha-icon-button', '', { onclick: () =>
            this._changeProgram(id, { favorite: !this._config.programs?.[id]?.favorite }) });
          const icon = el('ha-icon');
          star.append(icon);
          row.append(field, star, toggle);
          this._programList.append(row);
          return { id, field, toggle, star, icon, label };
        });
      }
      for (const { id, field, toggle, star, icon, label } of this._programFields) {
        const entry = this._config.programs?.[id];
        field.hass = this._hass;
        field.data = { name: entry?.name };
        toggle.checked = entry?.enabled !== false;
        star.disabled = !toggle.checked;
        star.label = join(this._text.favorite, entry?.name || label);
        star.setAttribute('aria-pressed', String(!!entry?.favorite));
        icon.icon = entry?.favorite ? 'mdi:star' : 'mdi:star-outline';
      }
    }

    _fill() {
      const offered = dryerEntities(this._hass);
      const ids = offered.length ? offered : [this._config.entity || 'sensor.dryer_operation_state'];
      const chosen = this._config.entity;
      const siblings = localEntries(this._hass, chosen).map((entry) => entry.entity_id);
      const mapping = entityIds(this._hass, this._config);
      this._fillPrograms(this._hass.states[mapping.program]);
      const timer = this._hass.states[mapping.wrinkle];
      const choices = wrinkleChoices(timer).filter((value) => value !== 'off');
      const target = this._hass.states[mapping.target];
      const targets = Array.isArray(target?.attributes.options) ? target.attributes.options : [];
      const key = JSON.stringify([ids, chosen, siblings, choices, mapping.target, targets]);
      if (key !== this._selectorKey) {
        this._selectorKey = key;
        this._wrinkle = choices.length ? section('wrinkle_settings', 'mdi:iron-outline', [
          { name: 'wrinkle_durations', selector: { select: { multiple: true, mode: 'dropdown',
            options: choices.map((value) => ({ value, label: choiceLabel(this._hass, timer, 'wrinkle', value) })) } } },
        ]) : undefined;
        this._entityField = { ...this._entityField, selector: { entity: { include_entities: ids } } };
        this._overrides = { ...this._overrides, schema: this._overrideFields.map((field) => ['ends_at', 'last_load'].includes(field.name) ? field
          : { ...field, selector: { entity: { ...field.selector.entity, include_entities: siblings.filter((id) => domainsFor(field.name).includes(id.split('.')[0])) } } }) };
        this._forms[0].schema = [this._entityField, contentSection(this._text)];
        const drying = targets.length ? section('target_settings', 'mdi:hanger', [
          { name: 'drying_targets', selector: { select: { multiple: true, mode: 'dropdown',
            options: targets.map(value => ({ value, label: choiceLabel(this._hass, target, 'target', value) })) } } },
        ]) : undefined;
        this._forms[1].schema = [drying, this._wrinkle, this._overrides].filter(Boolean);
      }
      this._forms[0].data = this._shown(this._config);
    }
  }

  if (customElements.get('dryer-tile')) return;
  customElements.define('dryer-tile-cycle', DryerCycleFeature);
  customElements.define('dryer-tile-editor', DryerTileEditor);
  customElements.define('dryer-tile-dialog', DryerDialog);
  customElements.define('dryer-tile', DryerTile);
  (window.customCardFeatures ||= []).unshift({
    type: 'dryer-tile-cycle',
    get name() { return editorText().cycleActions; },
    isSupported: (hass, { entity_id }) => isDryer(hass, entity_id),
  });
  listenForOpening('dryer_tile', watchers);
  (window.customCards ||= []).push({
    type: 'dryer-tile',
    name: 'Dryer Tile',
    description: 'Cycle status, pause and resume, and a dialog for local Home Connect dryer controls.',
    preview: true,
    getEntitySuggestion: (hass, entity) => isDryer(hass, entity) ? { config: { type: 'custom:dryer-tile', entity } } : null,
  });
  console.info(`Dryer Tile ${VERSION}`);
})();
