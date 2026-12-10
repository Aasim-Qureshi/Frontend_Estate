"""Real-estate report participants (valuers): build the list from the record,
complete unassigned roles to the Owner, and make the percentages total 100."""
import sys

# ── Report participants (valuers) ────────────────────────────────────────────

ALL_ROLES = ["inspection", "data", "report", "valuation", "conclusion", "approval"]


def _is_inspector_only(entry):
    roles = entry.get("roles") or []
    return entry.get("memberRole") == "inspector" or (
        roles == ["inspection"] and not entry.get("percentage")
    )


def extract_valuers(record):
    """
    Build the participant list from evalData.authorEntries (fallback:
    reportAuthors). Missing roles/percentage -> [] / "".
    Any role nobody holds is given to the Owner (company_admin).
    """
    eval_data = record.get("evalData") or {}
    # `valuers` is resolved by the backend (name / membershipNo / memberRole per
    # author); the raw evalData entries only carry the user id.
    raw = [
        v
        for v in (record.get("valuers") or [])
        if isinstance(v, dict) and v.get("signatoryId")
    ] or (
        eval_data.get("authorEntries")
        or eval_data.get("reportAuthors")
        or record.get("reportAuthors")
        or []
    )

    valuers = []
    for e in raw:
        if not isinstance(e, dict) or not e.get("signatoryId"):
            continue
        valuers.append(
            {
                "signatoryId": str(e["signatoryId"]),
                "title": e.get("title") or "",
                "roles": [r for r in (e.get("roles") or []) if r in ALL_ROLES],
                "percentage": str(e.get("percentage") or "").strip(),
                "name": str(e.get("name") or "").strip(),
                "membershipNo": str(e.get("membershipNo") or "").strip(),
                "memberRole": e.get("memberRole") or None,
            }
        )
    if not valuers:
        return []

    held = {r for v in valuers for r in v["roles"]}
    # The site has a single "valuation + conclusion" option, so either one counts as both.
    if held & {"valuation", "conclusion"}:
        held |= {"valuation", "conclusion"}
    missing = [r for r in ALL_ROLES if r not in held]
    if missing:
        owner = next((v for v in valuers if v["memberRole"] == "company_admin"), None)
        if owner is None:
            owner = next((v for v in valuers if not _is_inspector_only(v)), None)
        if owner is None:
            print(
                f"[WARNING] No owner found to receive unassigned roles: {missing}",
                file=sys.stderr,
                flush=True,
            )
        else:
            owner["roles"].extend(r for r in missing if r not in owner["roles"])

    _normalize_percentages(valuers)
    return valuers


def _to_hundredths(value):
    try:
        return int(round(float(str(value).strip() or 0) * 100))
    except ValueError:
        return 0


def _fmt_hundredths(n):
    whole, frac = divmod(n, 100)
    return f"{whole}.{frac:02d}".rstrip("0").rstrip(".")


def _normalize_percentages(valuers):
    """
    Make the percentages total exactly 100 (the site requires it) while staying
    as close as possible to the stored numbers: the difference is spread evenly
    over the non-inspector participants, any leftover hundredths go to the Owner
    (or the first of them). Inspector-only entries get "0".
    """
    owner_like = [v for v in valuers if not _is_inspector_only(v)]
    for v in valuers:
        if _is_inspector_only(v):
            v["percentage"] = "0"
    if not owner_like:
        return

    vals = [_to_hundredths(v["percentage"]) for v in owner_like]
    target = 10000
    for _ in range(10):
        diff = target - sum(vals)
        if diff == 0:
            break
        active = [i for i in range(len(vals)) if diff > 0 or vals[i] > 0]
        if not active:
            break
        share, rest = divmod(abs(diff), len(active))
        sign = 1 if diff > 0 else -1
        for i in active:
            vals[i] = max(0, vals[i] + sign * share)
        # leftover hundredths: Owner first, else first active
        owner_idx = next(
            (i for i in active if owner_like[i].get("memberRole") == "company_admin"),
            active[0],
        )
        vals[owner_idx] = max(0, vals[owner_idx] + sign * rest)

    for v, n in zip(owner_like, vals):
        v["percentage"] = _fmt_hundredths(n)
