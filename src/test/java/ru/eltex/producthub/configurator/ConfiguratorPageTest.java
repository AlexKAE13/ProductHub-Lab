package ru.eltex.producthub.configurator;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.security.test.context.support.WithUserDetails;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles({"dev", "test"})
class ConfiguratorPageTest {
    @Autowired MockMvc mvc;

    @Test
    @WithUserDetails("sales")
    void internalUserOpensPersonalConfigurator() throws Exception {
        mvc.perform(get("/configurator")).andExpect(status().isOk())
                .andExpect(content().string(containsString("data-owner=\"sales\"")))
                .andExpect(content().string(containsString("data-count=\"others\"")))
                .andExpect(content().string(containsString("<dt>Всего устройств</dt>")))
                .andExpect(content().string(containsString("<dt>Модели Eltex</dt>")))
                .andExpect(content().string(containsString("<dt>Модели конкурентов</dt>")))
                .andExpect(content().string(containsString("Подбор под тендер")));
    }

    @Test
    @WithUserDetails("sales")
    void exportValidatesTheSnapshot() throws Exception {
        var request = post("/configurator/export/pdf")
                .with(csrf())
                .contentType("application/json").content("""
                    {"profile":"mes","title":"MES","date":"2026-12-08","models":[],"rows":[]}
                    """);
        mvc.perform(request).andExpect(status().isBadRequest());
    }

    @Test
    @WithMockUser(roles = "PARTNER")
    void externalUserCannotExport() throws Exception {
        mvc.perform(post("/configurator/export/xlsx")
                .with(csrf())
                .contentType("application/json").content("{}")).andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(roles = "PARTNER")
    void externalUserCannotOpenInternalPage() throws Exception {
        mvc.perform(get("/configurator")).andExpect(status().isForbidden());
    }
}
