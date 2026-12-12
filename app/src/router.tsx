import { createBrowserRouter, Navigate } from 'react-router';
import { LoadingShell } from './components/LoadingShell';
import { AppShell } from './components/AppShell';
import { WIDE_PAGE } from './components/layout';
import { RequireRole } from './components/RequireRole';
import { RouteError } from './components/RouteError';
import { AdminOnly } from './features/insights/report/AdminOnly';
import { PrintShell } from './features/print/PrintShell';
import { MachinePage } from './pages/MachinePage';
import { MachinesPage } from './pages/MachinesPage';
import { NotFoundPage } from './pages/NotFoundPage';

// Only the shell and the machines pages (where the app opens) are in the first download; every
// other page is fetched when it is first opened, so the editors, the print views and the admin
// pages do not slow the start. The page shown stays until the next one has arrived.

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
    errorElement: <RouteError />,
    // Shown when the app is opened straight on a page that is still being fetched.
    hydrateFallbackElement: <LoadingShell />,
    children: [
      { index: true, element: <Navigate to="/machines" replace /> },
      // The machines being built, each with its own checks: where checks are started.
      { path: 'machines', element: <MachinesPage /> },
      {
        path: 'machines/new',
        lazy: async () => {
          const { NewMachinePage } = await import('./pages/NewMachinePage');
          return { element: <NewMachinePage /> };
        },
      },
      // How far every machine has come; a row opens the machine over nearly the whole window.
      {
        path: 'machines/dashboard',
        handle: WIDE_PAGE,
        lazy: async () => {
          const { MachineDashboardPage } = await import('./pages/MachineDashboardPage');
          return { element: <MachineDashboardPage /> };
        },
      },
      { path: 'machines/:id', element: <MachinePage /> },
      // An assembly instruction bound to the machine, signed off step by step.
      {
        path: 'machines/:id/assembly/:assemblyId',
        handle: WIDE_PAGE,
        lazy: async () => {
          const { MachineAssemblyPage } = await import('./pages/MachineAssemblyPage');
          return { element: <MachineAssemblyPage /> };
        },
      },
      {
        path: 'inspections',
        lazy: async () => {
          const { InspectionsPage } = await import('./pages/InspectionsPage');
          return { element: <InspectionsPage /> };
        },
      },
      // A check is started on a machine: pick the machine, then its check.
      {
        path: 'inspections/new',
        lazy: async () => {
          const { StartCheckPage } = await import('./pages/StartCheckPage');
          return { element: <StartCheckPage key="final" kind="final" /> };
        },
      },
      {
        path: 'inspections/:id',
        lazy: async () => {
          const { InspectionPage } = await import('./pages/InspectionPage');
          return { element: <InspectionPage kind="final" /> };
        },
      },
      // A machine's check's own checklist (admins; the page says so to others).
      {
        path: 'inspections/:id/checklist',
        lazy: async () => {
          const { ChecklistEditPage } = await import('./pages/ChecklistEditPage');
          return { element: <ChecklistEditPage kind="final" /> };
        },
      },
      // The quality checks done on machines: inspections of kind quality, listed apart.
      {
        path: 'quality-checks',
        lazy: async () => {
          const { InspectionsPage } = await import('./pages/InspectionsPage');
          return { element: <InspectionsPage kind="quality" /> };
        },
      },
      {
        path: 'quality-checks/new',
        lazy: async () => {
          const { StartCheckPage } = await import('./pages/StartCheckPage');
          return { element: <StartCheckPage key="quality" kind="quality" /> };
        },
      },
      {
        path: 'quality-checks/:id',
        lazy: async () => {
          const { InspectionPage } = await import('./pages/InspectionPage');
          return { element: <InspectionPage kind="quality" /> };
        },
      },
      {
        path: 'quality-checks/:id/checklist',
        lazy: async () => {
          const { ChecklistEditPage } = await import('./pages/ChecklistEditPage');
          return { element: <ChecklistEditPage kind="quality" /> };
        },
      },
      // A spot check: an inspection made on the fly on a machine, started on the machine's page.
      // They have no list of their own: the address without an id opens what they found.
      { path: 'spot-checks', element: <Navigate to="/deviations/spot" replace /> },
      {
        path: 'spot-checks/:id',
        lazy: async () => {
          const { SpotCheckPage } = await import('./pages/SpotCheckPage');
          return { element: <SpotCheckPage /> };
        },
      },
      // The Deviations page, for everyone: a tab to each kind of check, each with an address of its
      // own; the menu's entry opens the one that was open last. Keyed, so switching starts afresh.
      {
        path: 'deviations',
        lazy: async () => {
          const { LastDeviationLog } = await import('./pages/DeviationLogPage');
          return { element: <LastDeviationLog /> };
        },
      },
      {
        path: 'deviations/final',
        lazy: async () => {
          const { DeviationLogPage } = await import('./pages/DeviationLogPage');
          return { element: <DeviationLogPage key="final" kind="final" /> };
        },
      },
      {
        path: 'deviations/quality',
        lazy: async () => {
          const { DeviationLogPage } = await import('./pages/DeviationLogPage');
          return { element: <DeviationLogPage key="quality" kind="quality" /> };
        },
      },
      {
        path: 'deviations/spot',
        lazy: async () => {
          const { DeviationLogPage } = await import('./pages/DeviationLogPage');
          return { element: <DeviationLogPage key="spot" kind="spot" /> };
        },
      },
      {
        path: 'templates',
        lazy: async () => {
          const { TemplatesPage } = await import('./pages/TemplatesPage');
          return { element: <TemplatesPage /> };
        },
      },
      // Contributors and admins get the editor, inspectors the latest published revision (decided
      // in the page).
      // A machine template: its landing page (model, name, picture), then what is kept under it.
      {
        path: 'templates/:id/overview',
        lazy: async () => {
          const { TemplateEditorPage } = await import('./pages/TemplateEditorPage');
          return { element: <TemplateEditorPage /> };
        },
      },
      {
        path: 'templates/:id/assembly',
        lazy: async () => {
          const { TemplateAssemblyPage } = await import('./pages/TemplateAssemblyPage');
          return { element: <TemplateAssemblyPage /> };
        },
      },
      {
        path: 'templates/:id/assembly/:instructionId',
        lazy: async () => {
          const { AssemblyEditorPage } = await import('./pages/AssemblyInstructionPage');
          return { element: <AssemblyEditorPage /> };
        },
      },
      // Its final inspections: the tab, one final inspection, a revision of one.
      {
        path: 'templates/:id/final-inspections',
        lazy: async () => {
          const { TemplateFinalPage } = await import('./pages/TemplateFinalPage');
          return { element: <TemplateFinalPage /> };
        },
      },
      {
        path: 'templates/:id/final-inspections/:fiId',
        lazy: async () => {
          const { FinalInspectionPage } = await import('./pages/FinalInspectionPage');
          return { element: <FinalInspectionPage /> };
        },
      },
      {
        path: 'templates/:id/final-inspections/:fiId/revisions/:revision',
        lazy: async () => {
          const { TemplateRevisionPage } = await import('./pages/TemplateRevisionPage');
          return { element: <TemplateRevisionPage /> };
        },
      },
      // The tab's address from when a machine template had one final inspection.
      {
        path: 'templates/:id/final-inspection',
        lazy: async () => {
          const { OldFinalTabRedirect } = await import('./pages/TemplateFinalPage');
          return { element: <OldFinalTabRedirect /> };
        },
      },
      // Anything by its id alone, sent on to where it is. The address a final inspection (and a
      // revision of one) had when it and its machine template were one, so older links open it.
      {
        path: 'templates/:id',
        lazy: async () => {
          const { TemplateLookupPage } = await import('./pages/TemplateEditorPage');
          return { element: <TemplateLookupPage /> };
        },
      },
      {
        path: 'templates/:id/revisions/:revision',
        lazy: async () => {
          const { TemplateRevisionPage } = await import('./pages/TemplateRevisionPage');
          return { element: <TemplateRevisionPage /> };
        },
      },
      // A machine's quality checks: its Quality checks tab, one quality check, a revision of one.
      {
        path: 'templates/:id/quality-checks',
        lazy: async () => {
          const { QualityChecksPage } = await import('./pages/QualityChecksPage');
          return { element: <QualityChecksPage /> };
        },
      },
      {
        path: 'templates/:id/quality-checks/:qcId',
        lazy: async () => {
          const { QualityCheckPage } = await import('./pages/QualityCheckPage');
          return { element: <QualityCheckPage /> };
        },
      },
      {
        path: 'templates/:id/quality-checks/:qcId/revisions/:revision',
        lazy: async () => {
          const { TemplateRevisionPage } = await import('./pages/TemplateRevisionPage');
          return { element: <TemplateRevisionPage /> };
        },
      },
      // Assembly instructions to read: the machines (and general cards) that have them, one
      // machine's or card's instructions, one instruction (its latest revision) and a published
      // revision of one. An instruction is
      // read across the whole window: its steps get the width a desktop has.
      {
        path: 'assembly',
        lazy: async () => {
          const { AssemblyPage } = await import('./pages/AssemblyPage');
          return { element: <AssemblyPage /> };
        },
      },
      {
        path: 'assembly/models/:modelCode',
        lazy: async () => {
          const { AssemblyModelPage } = await import('./pages/AssemblyModelPage');
          return { element: <AssemblyModelPage key="model" /> };
        },
      },
      {
        path: 'assembly/general/:cardId',
        lazy: async () => {
          const { AssemblyModelPage } = await import('./pages/AssemblyModelPage');
          return { element: <AssemblyModelPage key="general" /> };
        },
      },
      {
        path: 'assembly/:id',
        handle: WIDE_PAGE,
        lazy: async () => {
          const { AssemblyInstructionPage } = await import('./pages/AssemblyInstructionPage');
          return { element: <AssemblyInstructionPage /> };
        },
      },
      {
        path: 'assembly/:id/revisions/:revision',
        handle: WIDE_PAGE,
        lazy: async () => {
          const { TemplateRevisionPage } = await import('./pages/TemplateRevisionPage');
          return { element: <TemplateRevisionPage key="assembly" assembly /> };
        },
      },
      // For those who write the documents: contributors and admins.
      {
        element: <RequireRole role="contributor" />,
        children: [
          // Steps and rows flagged as wrong: the tickets of those who fix the documents.
          {
            path: 'change-requests',
            lazy: async () => {
              const { ChangeRequestsPage } = await import('./pages/ChangeRequestsPage');
              return { element: <ChangeRequestsPage /> };
            },
          },
          // Drafts a contributor asked to have published, for an admin to sign off.
          {
            path: 'publish-requests',
            lazy: async () => {
              const { PublishRequestsPage } = await import('./pages/PublishRequestsPage');
              return { element: <PublishRequestsPage /> };
            },
          },
          // Two versions of a document side by side, across the whole window.
          {
            path: 'compare',
            handle: WIDE_PAGE,
            lazy: async () => {
              const { ComparePage } = await import('./pages/ComparePage');
              return { element: <ComparePage /> };
            },
          },
          {
            path: 'compare/:id',
            handle: WIDE_PAGE,
            lazy: async () => {
              const { ComparePage } = await import('./pages/ComparePage');
              return { element: <ComparePage /> };
            },
          },
        ],
      },
      {
        element: <RequireRole role="admin" />,
        children: [
          {
            path: 'insights',
            lazy: async () => {
              const { InsightsPage } = await import('./pages/InsightsPage');
              return { element: <InsightsPage /> };
            },
          },
          {
            path: 'settings',
            lazy: async () => {
              const { SettingsPage } = await import('./pages/SettingsPage');
              return { element: <SettingsPage /> };
            },
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  // Print routes (brief §6): the preview without the sidebar, signed in like every other page.
  {
    element: <PrintShell />,
    errorElement: <RouteError />,
    hydrateFallbackElement: <></>,
    children: [
      {
        path: 'inspections/:id/print',
        lazy: async () => {
          const { InspectionPrintPage } = await import('./pages/InspectionPrintPage');
          return { element: <InspectionPrintPage kind="final" /> };
        },
      },
      // A quality check's report: entire, or only its deviations.
      {
        path: 'quality-checks/:id/print',
        lazy: async () => {
          const { InspectionPrintPage } = await import('./pages/InspectionPrintPage');
          return { element: <InspectionPrintPage kind="quality" /> };
        },
      },
      // A spot check's findings, with their photos.
      {
        path: 'spot-checks/:id/print',
        lazy: async () => {
          const { InspectionPrintPage } = await import('./pages/InspectionPrintPage');
          return { element: <InspectionPrintPage kind="spot" /> };
        },
      },
      {
        path: 'templates/:id/print',
        lazy: async () => {
          const { TemplatePrintPage } = await import('./pages/TemplatePrintPage');
          return { element: <TemplatePrintPage /> };
        },
      },
      // The deviation log under the log page's filters, for the machine.
      {
        path: 'deviations/final/print',
        lazy: async () => {
          const { DeviationLogPrintPage } = await import('./pages/DeviationLogPrintPage');
          return { element: <DeviationLogPrintPage key="final" kind="final" /> };
        },
      },
      {
        path: 'deviations/quality/print',
        lazy: async () => {
          const { DeviationLogPrintPage } = await import('./pages/DeviationLogPrintPage');
          return { element: <DeviationLogPrintPage key="quality" kind="quality" /> };
        },
      },
      {
        path: 'deviations/spot/print',
        lazy: async () => {
          const { DeviationLogPrintPage } = await import('./pages/DeviationLogPrintPage');
          return { element: <DeviationLogPrintPage key="spot" kind="spot" /> };
        },
      },
      // The Insights report, admins only like Insights.
      {
        element: <AdminOnly />,
        children: [
          {
            path: 'insights/report',
            lazy: async () => {
              const { InsightsReportPage } = await import('./pages/InsightsReportPage');
              return { element: <InsightsReportPage /> };
            },
          },
        ],
      },
    ],
  },
]);
