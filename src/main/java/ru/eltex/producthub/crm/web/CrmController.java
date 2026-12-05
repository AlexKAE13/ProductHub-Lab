package ru.eltex.producthub.crm.web;

import java.util.List;

import jakarta.validation.Valid;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.validation.BindingResult;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.servlet.mvc.support.RedirectAttributes;

import ru.eltex.producthub.crm.domain.CrmData.Company;
import ru.eltex.producthub.crm.domain.CrmData.SiteKind;
import ru.eltex.producthub.crm.domain.CrmForms.AssignmentForm;
import ru.eltex.producthub.crm.domain.CrmForms.CompanyForm;
import ru.eltex.producthub.crm.domain.CrmForms.ContactForm;
import ru.eltex.producthub.crm.domain.CrmForms.Filter;
import ru.eltex.producthub.crm.domain.CrmForms.LegalForm;
import ru.eltex.producthub.crm.domain.CrmForms.SiteForm;
import ru.eltex.producthub.crm.service.CrmAccess;
import ru.eltex.producthub.crm.service.CrmCompanyService;
import ru.eltex.producthub.crm.service.CrmRuleException;
import ru.eltex.producthub.security.HubUserDetails;

@Controller
@RequestMapping("/crm")
public class CrmController {

    private static final String COMPANIES = "/crm/companies";
    private final CrmCompanyService companies;
    private final CrmAccess access;

    public CrmController(CrmCompanyService companies, CrmAccess access) {
        this.companies = companies;
        this.access = access;
    }

    @ModelAttribute("activeMenu")
    public String menu() {
        return "crm";
    }

    @GetMapping({"", "/companies"})
    public String list(@AuthenticationPrincipal HubUserDetails user, @Valid @ModelAttribute("filter") Filter filter,
                       BindingResult result, @RequestParam(defaultValue = "0") int page, Model model) {
        model.addAttribute("leading", access.require(user).leading());
        model.addAttribute("viewer", user.getFullName());
        model.addAttribute("managers", companies.managers(user));
        if (!result.hasErrors()) {
            model.addAttribute("page", companies.list(user, filter, Math.max(page, 0)));
        }
        return "crm/companies";
    }

    @GetMapping("/companies/{id}")
    public String detail(@AuthenticationPrincipal HubUserDetails user, @PathVariable long id,
                         @RequestParam(defaultValue = "false") boolean edit, Model model) {
        model.addAttribute("detail", companies.detail(user, id));
        boolean canAssign = edit && access.require(user).leading();
        model.addAttribute("editing", edit);
        model.addAttribute("canAssign", canAssign);
        model.addAttribute("managers", canAssign ? companies.managers(user) : List.of());
        return "crm/detail";
    }

    @GetMapping("/companies/new")
    public String newCompany(@AuthenticationPrincipal HubUserDetails user, Model model) {
        access.require(user);
        model.addAttribute("form", new CompanyForm(null, null, null, null, null, null, false));
        return form(model, null, "company", "crm.company.new", COMPANIES);
    }

    @PostMapping("/companies")
    public String addCompany(@AuthenticationPrincipal HubUserDetails user, @Valid @ModelAttribute("form") CompanyForm data,
                             BindingResult result, Model model) {
        access.require(user);
        if (!result.hasErrors()) {
            try {
                return "redirect:" + path(companies.addCompany(user, data), "");
            } catch (CrmRuleException error) {
                ruleError(model, error);
            }
        }
        return form(model, null, "company", "crm.company.new", COMPANIES);
    }

    @GetMapping("/companies/{id}/edit")
    public String editCompany(@AuthenticationPrincipal HubUserDetails user, @PathVariable long id, Model model) {
        Company company = companies.company(user, id);
        model.addAttribute("form", new CompanyForm(company.name(), company.category(), company.region(), company.industry(),
                company.channel(), company.version(), false));
        return form(model, company, "company", "crm.company.edit", path(id, "/edit"));
    }

    @PostMapping("/companies/{id}/edit")
    public String saveCompany(@AuthenticationPrincipal HubUserDetails user, @PathVariable long id,
                              @Valid @ModelAttribute("form") CompanyForm data, BindingResult result, Model model) {
        Company company = companies.company(user, id);
        if (!result.hasErrors()) {
            try {
                companies.editCompany(user, id, data);
                return "redirect:" + editingPath(id);
            } catch (CrmRuleException error) {
                ruleError(model, error);
            }
        }
        return form(model, company, "company", "crm.company.edit", path(id, "/edit"));
    }

    @GetMapping("/companies/{id}/legal/new")
    public String newLegal(@AuthenticationPrincipal HubUserDetails user, @PathVariable long id, Model model) {
        model.addAttribute("form", new LegalForm(null, "RU", "ИНН", null, null));
        return form(model, companies.company(user, id), "legal", "crm.legal.new", path(id, "/legal"));
    }

    @PostMapping("/companies/{id}/legal")
    public String addLegal(@AuthenticationPrincipal HubUserDetails user, @PathVariable long id,
                           @Valid @ModelAttribute("form") LegalForm data, BindingResult result, Model model) {
        Company company = companies.company(user, id);
        if (!result.hasErrors()) {
            try {
                companies.addLegal(user, id, data);
                return "redirect:" + editingPath(id);
            } catch (CrmRuleException error) {
                ruleError(model, error);
            }
        }
        return form(model, company, "legal", "crm.legal.new", path(id, "/legal"));
    }

    @GetMapping("/companies/{id}/sites/new")
    public String newSite(@AuthenticationPrincipal HubUserDetails user, @PathVariable long id, Model model) {
        model.addAttribute("form", new SiteForm(SiteKind.BRANCH, null, null, null));
        return siteForm(user, id, model);
    }

    @PostMapping("/companies/{id}/sites")
    public String addSite(@AuthenticationPrincipal HubUserDetails user, @PathVariable long id,
                          @Valid @ModelAttribute("form") SiteForm data, BindingResult result, Model model) {
        if (result.hasErrors()) {
            return siteForm(user, id, model);
        }
        companies.addSite(user, id, data);
        return "redirect:" + editingPath(id);
    }

    private String siteForm(HubUserDetails user, long id, Model model) {
        model.addAttribute("kinds", SiteKind.values());
        return form(model, companies.company(user, id), "site", "crm.site.new", path(id, "/sites"));
    }

    @GetMapping("/companies/{id}/contacts/new")
    public String newContact(@AuthenticationPrincipal HubUserDetails user, @PathVariable long id, Model model) {
        model.addAttribute("form", new ContactForm(null, null, null, null, List.of(), null));
        return contactForm(user, id, null, model);
    }

    @GetMapping("/companies/{id}/contacts/{contactId}/edit")
    public String editContact(@AuthenticationPrincipal HubUserDetails user, @PathVariable long id,
                              @PathVariable long contactId, Model model) {
        model.addAttribute("form", companies.contactForm(user, id, contactId));
        return contactForm(user, id, contactId, model);
    }

    @PostMapping({"/companies/{id}/contacts", "/companies/{id}/contacts/{contactId}/edit"})
    public String saveContact(@AuthenticationPrincipal HubUserDetails user, @PathVariable long id,
                              @PathVariable(required = false) Long contactId, @Valid @ModelAttribute("form") ContactForm data,
                              BindingResult result, Model model) {
        if (!result.hasErrors()) {
            try {
                companies.saveContact(user, id, contactId, data);
                return "redirect:" + editingPath(id);
            } catch (CrmRuleException error) {
                ruleError(model, error);
            }
        }
        if (contactId != null) {
            companies.contactForm(user, id, contactId);
        }
        return contactForm(user, id, contactId, model);
    }

    private String contactForm(HubUserDetails user, long id, Long contactId, Model model) {
        model.addAttribute("sites", companies.sites(user, id));
        return form(model, companies.company(user, id), "contact", contactId == null ? "crm.contact.new" : "crm.contact.edit",
                path(id, contactId == null ? "/contacts" : "/contacts/" + contactId + "/edit"));
    }

    @PostMapping("/companies/{id}/assignments")
    public String assign(@AuthenticationPrincipal HubUserDetails user, @PathVariable long id,
                         @Valid @ModelAttribute AssignmentForm data, BindingResult result, RedirectAttributes redirect) {
        if (result.hasErrors()) {
            if (!access.require(user).leading()) {
                throw new org.springframework.security.access.AccessDeniedException("CRM team lead required");
            }
            companies.company(user, id);
            redirect.addFlashAttribute("assignmentError", "crm.error.assignmentForm");
        } else {
            try {
                companies.assign(user, id, data);
            } catch (CrmRuleException error) {
                redirect.addFlashAttribute("assignmentError", error.code());
            }
        }
        return "redirect:" + editingPath(id);
    }

    private static void ruleError(Model model, CrmRuleException error) {
        model.addAttribute("ruleError", error.code());
        model.addAttribute("matchingCompany", error.match());
    }

    private static String form(Model model, Company company, String kind, String title, String action) {
        model.addAttribute("company", company);
        model.addAttribute("formKind", kind);
        model.addAttribute("titleKey", title);
        model.addAttribute("formAction", action);
        model.addAttribute("backPath", company == null ? COMPANIES : editingPath(company.id()));
        return "crm/form";
    }

    private static String path(long id, String suffix) {
        return COMPANIES + "/" + id + suffix;
    }

    private static String editingPath(long id) {
        return path(id, "?edit=true");
    }
}
