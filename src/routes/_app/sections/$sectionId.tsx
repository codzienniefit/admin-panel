import { createFileRoute } from "@tanstack/react-router";
import { SectionEditor } from "@/features/planSections/SectionEditor";

export const Route = createFileRoute("/_app/sections/$sectionId")({
	component: SectionRoute,
});

function SectionRoute() {
	const { sectionId } = Route.useParams();
	const navigate = Route.useNavigate();
	return (
		<SectionEditor
			sectionId={sectionId}
			onClose={() => navigate({ to: "/sections" })}
		/>
	);
}
