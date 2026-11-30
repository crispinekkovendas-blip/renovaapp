import { requireSession } from "@/lib/auth";
import { NewPatientForm } from "@/components/pacientes/new-patient-form";
import { Modal } from "@/components/modal";

export default async function NewPatientModal({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  // Cada página confere o acesso: o layout sozinho não protege (ver src/middleware.ts).
  await requireSession();
  const { erro } = await searchParams;
  return (
    <Modal>
      <NewPatientForm error={erro} closeHref="/pacientes" />
    </Modal>
  );
}
