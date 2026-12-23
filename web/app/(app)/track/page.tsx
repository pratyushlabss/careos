import { ButtonLink } from "@/components/ui/Button";
import { ListRow, PageHeader, Rows, Section } from "@/components/ui";

/** Track hub. Lists the trackers that exist today; every tracker is optional. */
export default function TrackPage() {
  return (
    <div className="flex max-w-read flex-col gap-8">
      <PageHeader title="Track" sub="Log what helps you. Each tracker takes a few seconds, and every one is optional." actions={<ButtonLink kind="secondary" href="/urgent/">Urgent help</ButtonLink>} />
      <Section title="Body">
        <Rows>
          <ListRow href="/alerts/#vitals" icon="heart" title="Heart rate and blood pressure" sub="Add a reading" />
        </Rows>
      </Section>
      <Section title="Medicines">
        <Rows>
          <ListRow href="/alerts/#medicines" icon="pill" title="Medicines today" sub="Mark a dose as taken" />
        </Rows>
      </Section>
    </div>
  );
}
