package ru.eltex.producthub.crm;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.redirectedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.regex.Pattern;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.test.context.support.WithUserDetails;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.util.HtmlUtils;

import ru.eltex.producthub.settings.Look;
import ru.eltex.producthub.settings.UiTheme;
import ru.eltex.producthub.settings.UserSettingsService;
import ru.eltex.producthub.settings.UserSettingsView;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:crm-test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1",
        "producthub.crm.demo=true",
        "producthub.import.on-first-start=false"
})
@AutoConfigureMockMvc
@ActiveProfiles({"dev", "test"})
@Transactional
class CrmCompaniesTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcTemplate db;

    @Autowired
    UserSettingsService settings;

    @Test
    @WithUserDetails("sales")
    void managerSearchesOnlyAssignedCompaniesAndCannotOpenOrChangeAnotherCard() throws Exception {
        long other = company("Орион Проект (демо)");
        mvc.perform(get("/crm").param("q", "0000 0000 01"))
                .andExpect(status().isOk())
                .andExpect(header().string("Server-Timing", containsString("app;dur=")))
                .andExpect(content().string(containsString("Северный Контур (демо)")))
                .andExpect(content().string(not(containsString("Мои компании"))));
        mvc.perform(get("/crm").param("q", "0000000002"))
                .andExpect(status().isOk())
                .andExpect(content().string(not(containsString("Орион Проект"))));
        mvc.perform(get("/crm/companies/{id}", other)).andExpect(status().isNotFound());
        mvc.perform(get("/crm/companies/{id}", company("Северный Контур (демо)")).param("edit", "true"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("/contacts/new")))
                .andExpect(content().string(not(containsString("/assignments"))));
        mvc.perform(post("/crm/companies/{id}/sites", other).with(csrf())
                        .param("kind", "SITE").param("name", "Чужая площадка"))
                .andExpect(status().isNotFound());
        mvc.perform(post("/crm/companies/{id}/assignments", company("Северный Контур (демо)")).with(csrf())
                        .param("scopeId", "0").param("direction", "ШПД").param("userId", user("sales")))
                .andExpect(status().isForbidden());

        mvc.perform(post("/crm/companies/{id}/legal", company("Северный Контур (демо)")).with(csrf())
                        .param("name", "Попытка дубля").param("country", "RU").param("identifierType", "ИНН")
                        .param("identifierNumber", "0000000002"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("Не удалось сохранить реквизит")))
                .andExpect(content().string(not(containsString("Орион Проект"))));
    }

    @Test
    @WithUserDetails("product")
    void internalHubRoleDoesNotGrantCrmAccess() throws Exception {
        mvc.perform(get("/")).andExpect(status().isOk()).andExpect(content().string(not(containsString("href=\"/crm\""))));
        mvc.perform(get("/crm")).andExpect(status().isForbidden());
    }

    @Test
    @WithUserDetails("admin")
    void generalAdministratorIsNotAutomaticallyACrmMember() throws Exception {
        mvc.perform(get("/crm/companies")).andExpect(status().isForbidden());
    }

    @Test
    @WithUserDetails("sales")
    void managerCreatesCompanyAddsLegalEntityAndGetsLinkOnDuplicate() throws Exception {
        mvc.perform(get("/crm/companies/new")).andExpect(status().isOk())
                .andExpect(content().string(containsString("Добавить компанию")));
        mvc.perform(post("/crm/companies").with(csrf()).param("name", "Демо Телеком")
                        .param("region", "Сибирь").param("industry", "Телеком").param("category", "Заказчик"))
                .andExpect(status().is3xxRedirection());
        long id = company("Демо Телеком");
        mvc.perform(post("/crm/companies").with(csrf()).param("name", "Демо Телеком"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("Подтверждаю создание отдельной записи")));
        mvc.perform(get("/crm/companies/{id}/legal/new", id)).andExpect(status().isOk());
        mvc.perform(post("/crm/companies/{id}/legal", id).with(csrf())
                        .param("name", "Демо Телеком ООО").param("country", "ru").param("identifierType", "инн")
                        .param("identifierNumber", "0000 0001 99"))
                .andExpect(redirectedUrl("/crm/companies/" + id + "?edit=true"));
        mvc.perform(post("/crm/companies/{id}/legal", company("Северный Контур (демо)")).with(csrf())
                        .param("name", "Дубликат").param("country", "RU").param("identifierType", "ИНН")
                        .param("identifierNumber", "0000000199"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("Юрлицо с таким реквизитом уже есть")))
                .andExpect(content().string(containsString("href=\"/crm/companies/" + id + "\"")));
        mvc.perform(get("/crm/companies/{id}/sites/new", id)).andExpect(status().isOk());
        mvc.perform(post("/crm/companies/{id}/sites", id).with(csrf()).param("kind", "BRANCH").param("name", "Филиал"))
                .andExpect(redirectedUrl("/crm/companies/" + id + "?edit=true"));
        mvc.perform(get("/crm/companies/{id}", id)).andExpect(status().isOk())
                .andExpect(content().string(containsString("Демо Телеком ООО")))
                .andExpect(content().string(containsString("Филиал")))
                .andExpect(content().string(containsString("Создание компании")));
        mvc.perform(post("/crm/companies/{id}/edit", id).with(csrf()).param("version", "0").param("name", "Демо Телеком 2"))
                .andExpect(status().is3xxRedirection());
        mvc.perform(post("/crm/companies/{id}/edit", id).with(csrf()).param("version", "0").param("name", "Устаревшая форма"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("Запись уже изменилась")));
    }

    @Test
    @WithUserDetails("head")
    void headFiltersAndTransfersOneDirectionWithHistory() throws Exception {
        long id = company("Северный Контур (демо)");
        mvc.perform(get("/crm").param("owner", user("crm-demo-sales")).param("region", "сибирь")
                        .param("industry", "Промышленность").param("category", "Заказчик").param("channel", "Прямой"))
                .andExpect(status().isOk())
                .andExpect(content().string(not(containsString("Компании команды"))))
                .andExpect(content().string(containsString("Северный Контур")))
                .andExpect(content().string(not(containsString("Орион Проект"))));
        mvc.perform(post("/crm/companies/{id}/assignments", id).with(csrf())
                        .param("scopeId", "0").param("direction", "Wi-Fi").param("userId", user("crm-demo-sales"))
                        .param("previousUserId", user("sales")))
                .andExpect(redirectedUrl("/crm/companies/" + id + "?edit=true"));
        mvc.perform(get("/crm/companies/{id}", id)).andExpect(status().isOk())
                .andExpect(content().string(containsString("Менеджер по продажам (sales)")))
                .andExpect(content().string(containsString("Тест Менеджер CRM 2 (crm-demo-sales)")))
                .andExpect(content().string(containsString(">head<")))
                .andExpect(content().string(containsString("ШПД")));
        assertEquals(2, db.queryForObject("select count(*) from crm_assignment where company_id = ?", Integer.class, id));
    }

    @Test
    @WithUserDetails("sales")
    void sameContactCanBeEditedAndUnlinkedFromOneOfTwoSites() throws Exception {
        long id = company("Северный Контур (демо)");
        long contact = db.queryForObject("select id from crm_contact where company_id = ?", Long.class, id);
        long site = db.queryForObject("select id from crm_site where company_id = ? and kind = 'BRANCH'", Long.class, id);
        mvc.perform(get("/crm/companies/{id}/contacts/{contact}/edit", id, contact))
                .andExpect(status().isOk()).andExpect(content().string(containsString("Сибирский филиал")))
                .andExpect(content().string(containsString("Площадка Северная")));
        mvc.perform(post("/crm/companies/{id}/contacts/{contact}/edit", id, contact).with(csrf())
                        .param("version", "0").param("name", "Тестовый контакт").param("phone", "+70000000000")
                        .param("siteIds", Long.toString(site)))
                .andExpect(redirectedUrl("/crm/companies/" + id + "?edit=true"));
        assertEquals(1, db.queryForObject("select count(*) from crm_contact_site where contact_id = ?", Integer.class, contact));
        assertEquals(1, db.queryForObject("select count(*) from crm_contact where company_id = ?", Integer.class, id));
        mvc.perform(get("/crm/companies/{id}", id)).andExpect(status().isOk())
                .andExpect(content().string(containsString("+70000000000")));
    }

    @Test
    @WithUserDetails("head")
    void companyActionsAppearOnlyInEditMode() throws Exception {
        long id = company("Северный Контур (демо)");
        String card = "/crm/companies/" + id;
        mvc.perform(get(card)).andExpect(status().isOk())
                .andExpect(content().string(containsString(card + "?edit=true")))
                .andExpect(content().string(containsString("Тестовый контакт")))
                .andExpect(content().string(not(containsString(card + "/edit"))))
                .andExpect(content().string(not(containsString(card + "/legal/new"))))
                .andExpect(content().string(not(containsString(card + "/sites/new"))))
                .andExpect(content().string(not(containsString(card + "/contacts/"))))
                .andExpect(content().string(not(containsString(card + "/assignments"))));
        mvc.perform(get(card).param("edit", "true")).andExpect(status().isOk())
                .andExpect(content().string(containsString("Готово")))
                .andExpect(content().string(containsString(card + "/edit")))
                .andExpect(content().string(containsString(card + "/legal/new")))
                .andExpect(content().string(containsString(card + "/sites/new")))
                .andExpect(content().string(containsString(card + "/contacts/new")))
                .andExpect(content().string(containsString(card + "/assignments")));
        mvc.perform(get(card + "/legal/new")).andExpect(status().isOk())
                .andExpect(content().string(containsString("href=\"" + card + "?edit=true\"")));
    }

    @Test
    @WithUserDetails("head")
    void listCardAndFormRenderInBothThemes() throws Exception {
        long userId = Long.parseLong(user("head"));
        long companyId = company("Северный Контур (демо)");
        Look defaults = Look.DEFAULT;
        for (UiTheme theme : UiTheme.values()) {
            Look look = new Look(theme, defaults.mode(), defaults.palette(), defaults.background(),
                    defaults.wallpaper(), null, defaults.blur(), defaults.dim());
            settings.save(userId, UserSettingsView.DEFAULTS.withLook(look));
            for (String page : new String[]{"/crm", "/crm/companies/" + companyId, "/crm/companies/new",
                    "/crm/companies/" + companyId + "?edit=true"}) {
                mvc.perform(get(page)).andExpect(status().isOk())
                        .andExpect(content().string(theme == UiTheme.MODERN
                                ? containsString("theme-modern") : not(containsString("theme-modern"))));
            }
        }
        settings.save(userId, UserSettingsView.DEFAULTS);
    }

    @Test
    @WithUserDetails("head")
    void toolbarReplacesAddActionOnlyWhenFiltersAreApplied() throws Exception {
        mvc.perform(get("/crm/companies").param("q", "Контур").param("region", "  "))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("Добавить компанию")))
                .andExpect(content().string(not(containsString("Сбросить фильтры"))))
                .andExpect(content().string(containsString("Северный Контур (демо)")));
        mvc.perform(get("/crm/companies").param("q", "Контур").param("region", "Сибирь").param("channel", "Прямой"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("Фильтры. Применено: 2")))
                .andExpect(content().string(containsString("Сбросить фильтры")))
                .andExpect(content().string(containsString("/crm/companies#crm-company-filters-toggle")))
                .andExpect(content().string(containsString("name=\"q\" value=\"Контур\"")))
                .andExpect(content().string(not(containsString("Добавить компанию"))));
        mvc.perform(get("/crm/companies").param("q", "0000 0000 01").header("HX-Request", "true"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("Северный Контур (демо)")))
                .andExpect(content().string(not(containsString("crm-company-toolbar"))));
        mvc.perform(get("/crm/companies").param("q", "абракадабра").header("HX-Request", "true"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("Найдено компаний: 0")));
    }

    @Test
    @WithUserDetails("head")
    void openingAndEditingACompanyRetainsSearchFiltersSortAndPage() throws Exception {
        String team = db.queryForObject("select team_code from crm_company where id = ?", String.class,
                company("Северный Контур (демо)"));
        for (int i = 0; i < 26; i++) {
            db.update("""
                    insert into crm_company (team_code, name, category, region, industry, channel)
                    values (?, ?, 'Заказчик', 'Сибирь', 'Промышленность', 'Прямой')
                    """, team, "Контур + %02d".formatted(i));
        }

        String list = "/crm/companies?q=%D0%9A%D0%BE%D0%BD%D1%82%D1%83%D1%80+%2B&region=%D0%A1%D0%B8%D0%B1%D0%B8%D1%80%D1%8C&descending=true&page=1";
        String html = mvc.perform(get("/crm/companies").param("q", "Контур +").param("region", "Сибирь")
                        .param("descending", "true").param("page", "1"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("aria-sort=\"descending\"")))
                .andExpect(content().string(not(containsString("Контур + 01"))))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        String card = "/crm/companies/" + company("Контур + 00");
        var link = Pattern.compile("href=\"(" + card + "[?]from=[^\"]+)\">Контур \\+ 00").matcher(html);
        assertTrue(link.find(), html);
        String cardAddress = HtmlUtils.htmlUnescape(link.group(1));
        String backLink = "href=\"" + list.replace("&", "&amp;") + "\">К списку";
        mvc.perform(get(URI.create(cardAddress)))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString(backLink)));
        mvc.perform(get(URI.create(cardAddress + "&edit=true")))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString(backLink)));
        mvc.perform(get(card).param("from", "https://example.com/crm/companies?q=Контур"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("href=\"/crm/companies\">К списку")));
    }

    private long company(String name) {
        return db.queryForObject("select id from crm_company where name = ?", Long.class, name);
    }

    private String user(String login) {
        return db.queryForObject("select id from app_user where login = ?", Long.class, login).toString();
    }
}
