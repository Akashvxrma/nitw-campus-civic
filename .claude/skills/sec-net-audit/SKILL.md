---
name: sec-net-audit
description: Perform defensive cybersecurity, network traffic, and local/authorized host security analysis with strict scope and safety boundaries.
---

# Cybersecurity & Network Analysis

1. **Authorization Scope:** Only scan or probe hosts, networks, and binaries explicitly owned or authorized by the user.
2. **Triage Workflow:** Start with passive/local inspection (`lsof -i`, `netstat`, `dig`, `openssl s_client`, `tshark` on captured pcaps, static binary/config review).
3. **Reporting:** Document findings with severity, exact evidence (headers, ports, configs), and concrete remediation steps.
