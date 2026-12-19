## ADDED Requirements

### Requirement: B2 only processes its fixed fixture for the authorized owner
The hosted probe SHALL fail closed unless its exact HTTPS origin and signed owner Access assertion are verified, and SHALL refuse uploads, query strings and unrecognized operations.

#### Scenario: Rejected requests cannot compute or write
- **WHEN** the assertion is missing or invalid, the owner is wrong, or an input body is sent
- **THEN** the probe rejects before parsing the fixture or accessing D1.

#### Scenario: Real fixture evidence
- **WHEN** the authorized owner calls a supported operation with no input
- **THEN** it operates on the bundled fixture only and returns bounded results, with the D1 probe confirming two independent revisions and one rejected stale save.

### Requirement: Deployment is manual and contains no provisioning
The deployment definition SHALL be owner-only on main, with no default public ingress and no migration or provider invocation.

#### Scenario: Rejected deployment context
- **WHEN** the workflow is not explicitly dispatched by the owner on main
- **THEN** it cannot use deployment credentials or deploy the sandbox.
