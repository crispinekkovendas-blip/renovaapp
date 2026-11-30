import { requireSession } from "@/lib/auth";
import { NewAppointment } from "@/components/agenda/new-appointment";
import type { NewAppointmentSearchParams } from "@/components/agenda/params";
import { Modal } from "@/components/modal";

export default async function NewAppointmentModal({
  searchParams,
}: {
  searchParams: Promise<NewAppointmentSearchParams>;
}) {
  // Cada página confere o acesso: o layout sozinho não protege (ver src/middleware.ts).
  await requireSession();
  return (
    <Modal>
      <NewAppointment params={await searchParams} />
    </Modal>
  );
}
