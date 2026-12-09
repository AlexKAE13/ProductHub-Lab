package ru.eltex.producthub.configurator;

import java.io.IOException;
import java.security.Principal;
import java.util.Locale;
import java.util.Map;
import java.util.ResourceBundle;
import java.util.stream.Collectors;

import jakarta.validation.Valid;

import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;

@Controller
public class ConfiguratorController {
    private static final ResourceBundle LABELS = ResourceBundle.getBundle("messages", Locale.forLanguageTag("ru"));
    private static final Map<String, String> TEXT = LABELS.keySet().stream()
            .filter(key -> key.startsWith("cfg."))
            .collect(Collectors.toUnmodifiableMap(key -> key.substring(4), LABELS::getString));

    private final ComparisonExportService exporter;

    public ConfiguratorController(ComparisonExportService exporter) {
        this.exporter = exporter;
    }

    @PostMapping(value = "/configurator/export/{format:pdf|xlsx}", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<byte[]> export(@PathVariable String format, @Valid @RequestBody ComparisonReport report)
            throws IOException {
        boolean pdf = format.equals("pdf");
        String mime = pdf ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(mime)).cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + report.profile() + "-"
                        + report.date() + "." + format + "\"")
                .body(pdf ? exporter.pdf(report) : exporter.xlsx(report));
    }

    @GetMapping("/configurator")
    public String home(Principal principal, Model model) {
        model.addAttribute("activeMenu", "configurator");
        model.addAttribute("catalogOwner", principal.getName());
        model.addAttribute("configuratorLabels", TEXT);
        return "configurator/index";
    }
}
