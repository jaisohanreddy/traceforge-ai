import { describe, expect, it } from "vitest";
import {
  classifyHeading,
  classifyStepByVerb,
  extractActions,
  indexRunbooks,
  matchRunbooks,
  splitRunbookSections,
} from "@/lib/analysis/runbook-matcher";
import { tokenize } from "@/lib/analysis/text";

const DATABASE_RUNBOOK = {
  name: "database-runbook.md",
  content: [
    "# Database Connection Failures",           // 1
    "",                                          // 2
    "## Symptoms",                               // 3
    "Payment requests fail when connections time out.", // 4
    "",                                          // 5
    "## Investigation",                          // 6
    "- Check database availability and connection pool saturation.", // 7
    "- Inspect database connection timeout errors.", // 8
    "",                                          // 9
    "## Remediation",                            // 10
    "1. Restore database connectivity.",         // 11
    "2. Restart affected services.",             // 12
    "   ```bash",                                // 13
    "   kubectl rollout restart deploy/payments", // 14
    "   ```",                                    // 15
    "",                                          // 16
    "## Rollback",                               // 17
    "- Revert the last connection pool config change.", // 18
  ].join("\n"),
};

describe("splitRunbookSections (C6)", () => {
  it("ignores headings inside fenced code blocks", () => {
    const sections = splitRunbookSections({
      name: "db.md",
      content: "# DB replica lag\n```bash\n# restart replica\nsystemctl restart pg\n```\n- Promote standby replica",
    });
    expect(sections.map((section) => section.heading)).toEqual(["DB replica lag"]);
    expect(sections[0]?.steps.map((step) => step.text)).toEqual(["Promote standby replica"]);
  });

  it("does not treat list items inside code blocks as steps", () => {
    const sections = splitRunbookSections({
      name: "x.md",
      content: "# Fix\n```yaml\n- name: not-a-step\n```\n- Real step",
    });
    expect(sections[0]?.steps.map((step) => step.text)).toEqual(["Real step"]);
  });

  it("records exact line ranges and attaches following code blocks as commands", () => {
    const sections = splitRunbookSections(DATABASE_RUNBOOK);
    const remediation = sections.find((section) => section.heading === "Remediation")!;
    expect([remediation.startLine, remediation.endLine]).toEqual([10, 16]);
    expect(remediation.steps[1]).toMatchObject({
      text: "Restart affected services.",
      lineNumber: 12,
      command: "kubectl rollout restart deploy/payments",
    });
  });

  it("supports checkbox list items", () => {
    const sections = splitRunbookSections({ name: "c.md", content: "# Fix\n- [ ] Drain the node\n- [x] Cordon it" });
    expect(sections[0]?.steps.map((step) => step.text)).toEqual(["Drain the node", "Cordon it"]);
  });
});

describe("heading and step classification (C5)", () => {
  it("classifies procedural headings", () => {
    expect(classifyHeading("Investigation")).toBe("investigation");
    expect(classifyHeading("Mitigation steps")).toBe("remediation");
    expect(classifyHeading("Roll back")).toBe("rollback");
    expect(classifyHeading("Symptoms")).toBe("symptoms");
    expect(classifyHeading("Escalation contacts")).toBe("escalation");
    expect(classifyHeading("Connection Pool Exhaustion")).toBe("topic");
  });

  it("classifies steps by leading verb", () => {
    expect(classifyStepByVerb("Inspect the pool")).toBe("investigation");
    expect(classifyStepByVerb("**Restart** the pod")).toBe("remediation");
    expect(classifyStepByVerb("Roll back to v41")).toBe("rollback");
    expect(classifyStepByVerb("Reverting the deploy")).toBe("rollback");
    expect(classifyStepByVerb("Ensure everyone is informed")).toBeNull();
  });
});

describe("matchRunbooks (C3, C4)", () => {
  it("matches relevant sections with exact citations", () => {
    const index = indexRunbooks([DATABASE_RUNBOOK]);
    const matches = matchRunbooks(tokenize("payments Database connection timeout"), index);
    expect(matches.length).toBeGreaterThan(0);
    const investigation = matches.find((match) => match.heading === "Investigation");
    expect(investigation).toMatchObject({ filename: "database-runbook.md", startLine: 6, sectionKind: "investigation" });
    expect(investigation?.matchedTerms).toEqual(expect.arrayContaining(["database", "connection", "timeout"]));
    for (const match of matches) {
      expect(match.score).toBeGreaterThanOrEqual(0.2);
      expect(match.matchedTerms.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("C4: rejects a section that shares a single generic term", () => {
    const index = indexRunbooks([
      { name: "hr.md", content: "# Onboarding\n- Give new hires access to the payment portal" },
    ]);
    expect(matchRunbooks(tokenize("checkout payment declined by gateway"), index)).toEqual([]);
  });

  it("C3: engine wording never contributes match terms", () => {
    // The incident terms come only from log text; "detected" and "event" are
    // engine vocabulary and are also stop words.
    const index = indexRunbooks([
      { name: "net.md", content: "# Network\n- Check connection pool settings\n- Event detected handling" },
    ]);
    expect(matchRunbooks(tokenize("service=search deadline exceeded"), index)).toEqual([]);
  });

  it("returns nothing when there are no runbooks", () => {
    expect(matchRunbooks(tokenize("database timeout"), indexRunbooks([]))).toEqual([]);
  });
});

describe("extractActions (C5)", () => {
  it("separates investigation, remediation and rollback and excludes symptoms", () => {
    const index = indexRunbooks([DATABASE_RUNBOOK]);
    const matches = matchRunbooks(tokenize("payments Database connection timeout"), index);
    const actions = extractActions(matches, index);

    expect(actions.investigation.map((action) => action.lineNumber)).toEqual([7, 8]);
    expect(actions.remediation.map((action) => action.lineNumber)).toEqual([11, 12]);
    expect(actions.rollback.map((action) => action.text)).toEqual(["Revert the last connection pool config change."]);
    expect(actions.general).toEqual([]);
    expect(actions.remediation[1]?.command).toBe("kubectl rollout restart deploy/payments");
    expect(actions.remediation.every((action) => action.classifiedBy === "section-heading")).toBe(true);
    const allLines = Object.values(actions).flat().map((action) => action.lineNumber);
    expect(allLines).not.toContain(4);
  });

  it("classifies steps under topic headings by verb", () => {
    const index = indexRunbooks([{
      name: "pool.md",
      content: "## Connection Pool Exhaustion\n1. Inspect the database connection pool.\n2. Restart the database proxy.\n3. Notify stakeholders.",
    }]);
    const matches = matchRunbooks(tokenize("database connection pool exhausted"), index);
    const actions = extractActions(matches, index);
    expect(actions.investigation.map((action) => action.text)).toEqual(["Inspect the database connection pool."]);
    expect(actions.remediation.map((action) => action.text)).toEqual(["Restart the database proxy."]);
    expect(actions.general.map((action) => action.classifiedBy)).toEqual(["unclassified"]);
  });

  it("does not pull steps from unrelated chapters of the same runbook", () => {
    const index = indexRunbooks([{
      name: "ops.md",
      content: [
        "# Operations",
        "## Database Timeouts",
        "### Remediation",
        "- Restart the database proxy.",
        "## Disk Pressure",
        "### Remediation",
        "- Expand the volume.",
      ].join("\n"),
    }]);
    const matches = matchRunbooks(tokenize("database proxy timeout"), index);
    const actions = extractActions(matches, index);
    expect(actions.remediation.map((action) => action.text)).toEqual(["Restart the database proxy."]);
  });
});
