# EspDesktop Developer Reference

Internal reference for contributors and maintainers. End-user installation and
usage documentation lives in the root `README.md` and under `docs/`.

## Getting Started

- [Development Environment](development-environment.md) - install and verify the
  complete local toolchain.
- [Working Tree Rules](working-tree-rules.md) - protect unrelated work and keep
  changes focused.

## Workflows

- [Desk collection](desk-concepts/README.md) - preview ten homepage designs inspired by different workspaces.

- [Live Device Runtime Tests](device-runtime-tests.md) - optional health and crash observation for an explicitly selected panel.

- [Documentation Search and Answer Visibility](docs-discovery.md) - build checks,
  crawler hosting, Search Console ownership, and measurement.
- [Docs mobile performance baseline](hosting/mobile-baseline-2026-11-12.md) -
  measured page weight and performance budgets for the setup journey.
- [Homepage concepts](homepage-concepts/README.md) - compare twenty-six interactive
  design studies locally, separate from the published site.

- [Task Router](task-router.md) - choose the correct workflow for a change.
- [Task Playbooks](playbooks/README.md) - exact edit, generation, stop, and
  verification steps.
- [Check Matrix](check-matrix.md) - choose checks from the paths changed.
- [Failure Cookbook](failure-cookbook.md) - diagnose common failure patterns.
- [Checks and Releases](checks-and-releases.md) - understand the check graph,
  release boundary, and confidence model.

## Architecture

- [Architecture](architecture.md) - how the product surfaces fit together.
- [Source of Truth Contract](source-of-truth.md) - authored and generated file
  ownership.
- [Compatibility Contract](compatibility-contract.md) - upgrade-sensitive
  formats and behavior.
- [Architecture Decision Records](adr/README.md) - accepted decisions and their
  historical context.

## Subsystems

- [Companion Architecture](companion-architecture.md)
- [Card Contract](card-contract.md)
- [Generated Card Runtime Coverage](generated/card-runtime-coverage.md)
- [Card Type Map](card-type-map.md)
- [Saved-Configuration Normalization](saved-config-normalization.md)
- [Web Configurator](web-configurator.md)
- [Firmware UI](firmware.md)
- [Panel Identity Storage](panel-identity.md)
- [Devices and Builds](devices-and-builds.md)
- [Modal Layout System](modal-layout-system.md)
- [Display Lifecycle Transition Contract](display-lifecycle.md)
- [Font Guidelines](font-guidelines.md)

## Upstream Ports

- [EspControl monthly sync: 2 October–2 November 2026](upstream-sync/2026-11-02.md) — 132 merged PRs, 25 new ports and full source accounting.

- [EspControl five-day sync: 12–17 October 2026](upstream-sync/2026-10-17.md) — 55 merged PRs, eight new ports and destination validation.
- [EspControl two-week sync: 1–15 October 2026](upstream-sync/2026-10-15.md) — 74 merged PRs and the current migration audit.

- [EspControl monthly sync: 10 September–10 October 2026](upstream-sync/2026-10-10.md) — all 152 source PRs, 60 individual port PRs and validation evidence.
- [October firmware compiler logs](upstream-sync/2026-10-10-firmware-logs/README.md) — compressed output with hashes, including retained failed attempts.
- [EspControl sync: 1–22 September 2026](upstream-sync/2026-09-22.md) — complete source PR accounting and destination adaptations.

## Historical Records

- [Historical Records Index](history/README.md) - dated investigations and
  measurement baselines that are not current operational guidance.
