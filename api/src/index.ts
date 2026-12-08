/**
 * Bundle entry point (package.json "main" → dist/index.cjs). Each function module registers
 * itself with `app.http()` when imported, so every function must be imported here.
 * SWA has an open issue with ≥ 40 registrations on Node 22 — keep the count well below that.
 */
import './functions/change-requests';
import './functions/deviations';
import './functions/follow-ups';
import './functions/images';
import './functions/insights';
import './functions/inspection-state';
import './functions/inspections';
import './functions/machine-assemblies';
import './functions/machine-checks';
import './functions/machines';
import './functions/me';
import './functions/publish-requests';
import './functions/settings';
import './functions/template-revisions';
import './functions/templates';
import './functions/users';
