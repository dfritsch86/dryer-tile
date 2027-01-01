"""Invented dryer entities for the isolated workshop preview."""

from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity import Entity

DATA = {
    "sensor": {
        "operation_state": ("ready", {}),
        "active_program": ("Cottons", {}),
        "laundry_reload": ("impossible", {}),
        "laundry_load_recommendation": (9, {"unit_of_measurement": "kg"}),
        "program_progress": (0, {"unit_of_measurement": "%"}),
        "estimated_remaining_program_time": (2.25, {"unit_of_measurement": "h"}),
        "remaining_program_time": (0.7, {"unit_of_measurement": "h"}),
        "laundry_message": ("none", {}),
        "host": ("192.0.2.34", {}),
        "wifi_signal_strength": (-54, {"unit_of_measurement": "dBm"}),
        "door_state": ("closed", {}),
        "energy_consumed": (138.4, {"unit_of_measurement": "kWh", "device_class": "energy", "state_class": "total_increasing"}),
        "last_load": (1.2, {"unit_of_measurement": "kWh"}),
    },
    "binary_sensor": {
        "remote_control_active": (True, {}),
        "remote_start_allowed": (True, {}),
        "connection": (True, {"device_class": "connectivity"}),
        **{key: (False, {}) for key in (
            "condensate_container_full", "lint_filter_full", "dryer_clean_self_cleaning_module",
            "maintenance_reminder", "door_open", "program_aborted"
        )}
    },
    "select": {
        "program": ("Cottons", {"options": [
            "Cottons", "Bed linens", "laundrycare_dryer_program_cottoneco_cottoneco_cottoneco",
            "laundrycare_dryer_program_cottoneco_cottoneco_ecocottoneu23",
            "laundrycare_dryer_program_delicates_delicates_delicates",
            "laundrycare_dryer_program_inbasket_inbasket_inbasket",
            "laundrycare_dryer_program_pillow_pillow_pillow",
            "laundrycare_dryer_program_waterproof_waterproof_waterproof",
            "laundrycare_dryer_program_wool_wool_wool", "Long program name for delicate and mixed fabrics",
        ]}),
        "laundry_drying_target": ("Cupboard dry", {"options": ["Iron dry", "Cupboard dry", "Cupboard dry plus"]}),
        "laundry_wrinkle_guard": ("min120", {"options": ["off", "min120", "min180", "min30", "min60", "min90"]}),
        "laundry_iron_dry_fine_adjust": ("off", {"options": ["off", "plus1", "plus2", "plus3"]}),
        "laundry_cupboard_dry_fine_adjust": ("plus1", {"options": ["off", "plus1", "plus2", "plus3"]}),
        "laundry_cupboard_dry_plus_fine_adjust": ("plus2", {"options": ["off", "plus1", "plus2", "plus3"]}),
        "laundry_end_signal_volume": ("Loud", {"options": ["Quiet", "Loud"]}),
        "laundry_key_signal_volume": ("Quiet", {"options": ["Quiet", "Loud"]}),
    },
    "switch": {
        "laundry_gentle": (True, {}),
        "half_load": (False, {}),
        "laundry_speed_perfect": (False, {}),
        "laundry_wrinkle_guard": (True, {}),
        "child_lock": (False, {}),
        "power_state": (True, {}),
    },
    "number": {
        "finish_in": (0, {"min": 0, "max": 86400, "step": 60, "unit_of_measurement": "s"}),
        "laundry_brightness": (80, {"min": 0, "max": 100, "step": 10, "unit_of_measurement": "%"})},
    "button": {key: (None, {}) for key in ("start_program", "pause_program", "resume_program", "abort_program")},
}


class PreviewEntity(Entity):
    _attr_should_poll = False
    _attr_device_info = DeviceInfo(identifiers={("homeconnect_ws", "preview-dryer")}, name="Dryer", model="Dryer", manufacturer="Bosch", model_id="WRB247C40")

    def __init__(self, domain, key, value, attributes):
        self.entity_id = f"{domain}.example_dryer_{key}"
        self._attr_unique_id = f"example-{domain}_{key}"
        self._attr_translation_key = key if key == "connection" else f"{domain}_{key}"
        if key.startswith("remote_"):
            self._attr_translation_key = f"binary_{key}"
        self._attr_name = key.replace("_", " ").capitalize()
        self._attr_extra_state_attributes = attributes
        self.value = value

    @property
    def state(self):
        if isinstance(self.value, bool):
            return "on" if self.value else "off"
        return self.value


def add_fixture(async_add_entities, domain):
    async_add_entities(PreviewEntity(domain, key, value, attributes) for key, (value, attributes) in DATA[domain].items())
