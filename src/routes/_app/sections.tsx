import { createFileRoute, Outlet } from "@tanstack/react-router";
import { PlanSectionsPage } from "@/features/planSections/PlanSectionsPage";

export const Route = createFileRoute("/_app/sections")({
	component: SectionsRoute,
});

function SectionsRoute() {
	const navigate = Route.useNavigate();
	return (
		<>
			<PlanSectionsPage
				onOpen={(sectionId) =>
					navigate({ to: "/sections/$sectionId", params: { sectionId } })
				}
				onCreate={() => navigate({ to: "/sections/new" })}
			/>
			{/* The editor opens over the list, which stays mounted and scrolled. */}
			<Outlet />
		</>
	);
}
