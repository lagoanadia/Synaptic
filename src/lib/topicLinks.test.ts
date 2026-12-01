import { describe, expect, it } from "vitest";
import { topicLinks } from "./topicLinks";

const src = `# Spring
## Inyección de dependencias
Spring crea los beans y los pasa por el constructor. @Component y @Service son beans.

## Rutas
@GetMapping y @PostMapping usan @PathVariable.
---
# Docker
Un volumen (Docker) guarda datos fuera del contenedor.`;

const c = (id: string, title: string, term?: string) => ({ id, title, term });

describe("topic links", () => {
  it("links concepts under the same heading, the heading's concept as hub", () => {
    const links = topicLinks(src, [c("di", "Inyección de dependencias"), c("comp", "@Component"), c("serv", "@Service"), c("get", "@GetMapping"), c("path", "@PathVariable"), c("vol", "Volumen (Docker)"), c("cont", "Contenedor")]);
    expect(links).toContainEqual(["di", "comp"]);
    expect(links).toContainEqual(["di", "serv"]);
    expect(links).toContainEqual(["get", "path"]);
    expect(links.some(([a, b]) => [a, b].includes("vol") && [a, b].includes("cont"))).toBe(true);
    // Different topics stay apart.
    expect(links.some(([a, b]) => [a, b].includes("di") && [a, b].includes("get"))).toBe(false);
  });
  it("leaves alone what appears nowhere", () => {
    expect(topicLinks(src, [c("x", "Kubernetes"), c("y", "SAP")])).toEqual([]);
  });
});
