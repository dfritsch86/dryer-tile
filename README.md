# Dryer Tile

Dryer Tile shows the current cycle in a compact Home Assistant tile. Tap it to open the dryer controls, settings, and energy history.

**Made for** dryers connected through the local [Home Connect Direct](https://github.com/Asmir1975/homeconnect_direct) integration (`homeconnect_ws`). The cloud Home Connect integration uses different entities.

<img src="https://raw.githubusercontent.com/dfritsch86/dryer-tile/main/images/demo.gif" width="309" alt="Opening Dryer Tile, expanding cycle settings and visiting Settings and Device">

| Light | Dark |
| --- | --- |
| <img src="https://raw.githubusercontent.com/dfritsch86/dryer-tile/main/images/ready.png" width="350" alt="Dryer ready with duration and finish estimates"> | <img src="https://raw.githubusercontent.com/dfritsch86/dryer-tile/main/images/ready-dark.png" width="350" alt="Dryer controls in dark mode"> |

- Pause or resume a cycle directly from the dashboard.
- Rename, hide and pin programs in the visual editor.
- See when drying is done, even while wrinkle protection keeps the drum turning.
- Check alerts and energy use without leaving the dialog.

## Requirements

- Home Assistant 2026.9 or later
- A local Home Connect dryer with an enabled operation state sensor

## Installation

[![Open the repository in Home Assistant](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=dfritsch86&repository=dryer-tile&category=plugin)

In **Settings → Marketplace**, choose **Add from link** and enter `https://github.com/dfritsch86/dryer-tile`. Install **Dryer Tile** and reload your dashboard.

For manual installation, download [dryer-tile.js](https://github.com/dfritsch86/dryer-tile/releases/latest/download/dryer-tile.js), copy it to `config/www/` and add `/local/dryer-tile.js` as a JavaScript module in dashboard resources.

## Usage

Select **Dryer Tile** in the card picker and choose the dryer's **Operation state** sensor. The card finds the other controls on the same local device, even if you have renamed their entity IDs.

```yaml
type: custom:dryer-tile
entity: sensor.example_dryer_operation_state
```

Use **Entity overrides** in the editor to pick alternate entities from that device or an optional sensor for the last load. The card calculates the estimated end time from the remaining duration and the time it was reported. An optional timestamp sensor serves as a fallback if that estimate is unavailable. Last-load energy needs a sensor that retains the difference between meter readings across cycles.

<img src="https://raw.githubusercontent.com/dfritsch86/dryer-tile/main/images/overrides.png" width="350" alt="Choose a different sensor in Entity overrides">

The built-in **Dryer pause and resume** feature shows the available action while the dryer runs or pauses. It can also be added to a native tile for the operation state sensor.

<img src="https://raw.githubusercontent.com/dfritsch86/dryer-tile/main/images/tile-drying.png" width="350" alt="Pause on the dashboard during drying">

Open **Programs** in the visual editor to rename programs or hide them from the menu. Select a star to pin a favorite above the divider. Select it again to unpin it. Favorites keep their original order. Hidden favorites stay hidden. Clear a name to restore the original. These settings apply only to this card. If the dryer selects a hidden program, you can still see the current selection.

| Programs in the editor | Favorites in the menu |
| --- | --- |
| <img src="https://raw.githubusercontent.com/dfritsch86/dryer-tile/main/images/names.png" width="350" alt="Naming and starring programs"> | <img src="https://raw.githubusercontent.com/dfritsch86/dryer-tile/main/images/favorites.png" width="350" alt="Two favorites pinned above other programs"> |

## Open from a badge or notification

Under **Content → Deep link**, enter a unique name such as `dryer` (YAML option `deep_link: dryer`). Add `#dryer` to the URL of the view containing the tile, for example `/dashboard-home/laundry#dryer`. Use that path as the badge’s navigation path or the notification’s destination. The tile opens its dialog once and removes the fragment. Leave the field empty to disable this behavior.

## The pop-up

In the visual editor, open **Drying target** and choose **Allowed targets** to limit the menu and guide to settings your dryer supports. Clear the selection to show all targets the integration offers. The card still displays the current target if it is hidden. In YAML, use the exact values from your select entity, for example `drying_targets: [irondry, cupboarddry, cupboarddryplus]`.

Tap the information icon beside **Program** or **Drying target** to compare choices without changing the dryer. The guide puts the selected option first when it has a description. It follows your program names and hidden choices. Options without verified guidance remain in the selector. The information is included in the card and works offline.

The summaries draw on [Bosch’s program guide](https://www.bosch-home.com/de/bosch-erleben/magazin/haushaltstipps/trocknerprogramme) and the [WRB247C40 manual](https://media3.bsh-group.com/Documents/9002024473_B.pdf#page=19). Maximum dry loads appear only for that model where documented. Check the care label and the instructions for your appliance.

Tap **Cycle settings** below the drying target to adjust Gentle, Half load, Speed Perfect and Finish in. The collapsed row summarizes active settings.

<img src="https://raw.githubusercontent.com/dfritsch86/dryer-tile/main/images/cycle.png" width="350" alt="Expanded cycle settings">

The main page shows the current cycle and the controls reported by your dryer. Read-only settings retain their values. Unavailable switches stay in place and turn gray. A blue message lists options unavailable with the selected program. Other controls without a current value show a dash. The dryer decides which settings and choices are available at any given time. When you change the program, the card briefly blocks changes to related controls so it can update them together as the dryer reports their availability.

When the dryer has a power switch, use the power button in the header. Start, Stop and switching off during a cycle ask for confirmation. Program changes take effect without a prompt by default. Some dryers start immediately when you select a program. For those models, turn on **Ask before changing the program** under **Interactions** in the visual editor or set `confirm_program_change: true` in YAML.

While the dryer is ready, **Duration** follows the selected program’s estimated total time. **Ends** assumes you start now and accounts for a longer **Finish in** time. The previous estimates stay visible while the dryer reports a new program’s settings, for up to four seconds. The remaining time during a cycle comes from a separate sensor.

Enable the optional **Finish in** number in Home Assistant to schedule a finish. Choose hours first, then minutes. Choosing a different hour selects its first valid minute. Nine hours means the cycle should finish nine hours after you press Start. To clear a delay, return to the program duration or zero where the dryer supports it. The card sends the selected value to the dryer and runs no background timer.

**Settings** shows wrinkle guard, child lock, all supported fine adjustments, sound, and display settings. Some dryers advertise durations they reject. In the card editor, open **Wrinkle guard** and pick the allowed durations, for example 60 and 120 minutes. Leave the list empty for all reported durations. Off stays available whenever the dryer offers it. In YAML the same example is `wrinkle_durations: [min60, min120]`. A switch is used when the timer is absent or you choose the switch in **Entity overrides**. Changing the switch can wake the dryer.

<img src="https://raw.githubusercontent.com/dfritsch86/dryer-tile/main/images/durations.png" width="350" alt="Selecting the wrinkle guard durations supported by the dryer">

**Device** repeats active warnings and errors and shows available details such as door position, cycle phase, remote permissions, Wi-Fi signal, IP address and completed cycles. Enable optional diagnostic sensors in Home Assistant to see their values. The IP row disappears when no address is available. Energy readings and up to 14 days of daily consumption appear when available.

<img src="https://raw.githubusercontent.com/dfritsch86/dryer-tile/main/images/device.png" width="350" alt="Device information and daily energy use">

Remote control allows commands in general. Remote start separately permits starting a program. When either is off, the card hides Start and explains the missing permission when otherwise ready. Pause and Stop use their own availability. If the dryer is ready but Home Assistant cannot confirm remote start permission, the card can suggest checking the setting on the appliance.

### Open it from elsewhere

Use a `fire-dom-event` action on the same dashboard page as the tile. The optional page is `settings` or `device`. Existing links to `options` still open Settings.

```yaml
tap_action:
  action: fire-dom-event
  dryer_tile:
    entity: sensor.example_dryer_operation_state
    page: settings
```

## How it behaves

When the dryer reports that drying has finished, the tile can show **Done** during wrinkle protection, while the drum may still turn. The dialog offers Stop as long as the appliance makes it available.

The card uses native Home Assistant elements and supports English, German, Spanish, French, Italian, and Dutch.

The [browser tests](tests/) run in Home Assistant with a simulated dryer. If a control is missing or behaves unexpectedly, [open an issue](https://github.com/dfritsch86/dryer-tile/issues) with your dryer model and the versions of Home Assistant, the integration and the card. Remove personal details from screenshots.

## License

MIT. This project is independent of Home Assistant and Home Connect.
