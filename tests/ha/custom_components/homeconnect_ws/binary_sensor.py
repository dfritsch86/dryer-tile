from .entity import add_fixture


async def async_setup_entry(hass, entry, async_add_entities):
    add_fixture(async_add_entities, "binary_sensor")
