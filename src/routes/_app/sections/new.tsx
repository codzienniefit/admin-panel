import { createFileRoute } from "@tanstack/react-router";
import { SectionEditor } from "@/features/planSections/SectionEditor";

export const Route = createFileRoute("/_app/sections/new")({
	component: NewSectionRoute,
});

function NewSectionRoute() {
	const navigate = Route.useNavigate();
	return (
		<SectionEditor
			sectionId={null}
			onClose={() => navigate({ to: "/sections" })}
		/>
	);
}
