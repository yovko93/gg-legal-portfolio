import {
  inquiryReference,
  isService,
  singleAddress,
  type ServiceId,
  type Submission,
} from "../../shared/inquiry";

export type MailRoute = { from: string; to: string };

// Keep mail headers independent of visitor input and editable website copy.
const services = {
  appeal: { label: "Жалби", description: "Жалба до административен орган" },
  contract: { label: "Договори", description: "Изготвяне на договор" },
  authority: { label: "За възложители", description: "Документация за възложител" },
  bidder: { label: "За участници", description: "Оферта за обществена поръчка" },
} satisfies Record<ServiceId, { label: string; description: string }>;

export function buildNotification(inquiry: Submission, route: MailRoute) {
  if (!isService(inquiry.service) || !singleAddress(inquiry.email)) {
    throw new Error("Invalid notification details");
  }
  const service = services[inquiry.service];
  const reference = inquiryReference(inquiry.submissionId);
  const lines = ["Име: " + inquiry.name, "Имейл: " + inquiry.email, "Услуга: " + service.description];
  if (inquiry.deadline) {
    lines.push("Желан срок: " + inquiry.deadline.split("-").reverse().join(".") + " г.");
  }
  lines.push("", inquiry.message);

  return {
    from: `Георги | Уебсайт <${route.from}>`,
    to: [route.to] satisfies [string],
    reply_to: inquiry.email,
    subject: `Ново запитване — ${service.label} · ${reference}`,
    text: lines.join("\n"),
  };
}
