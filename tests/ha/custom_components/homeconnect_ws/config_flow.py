from homeassistant import config_entries


class PreviewFlow(config_entries.ConfigFlow, domain="homeconnect_ws"):
    async def async_step_user(self, user_input=None):
        await self.async_set_unique_id("preview-dryer")
        self._abort_if_unique_id_configured()
        return self.async_create_entry(title="Dryer preview", data={})
