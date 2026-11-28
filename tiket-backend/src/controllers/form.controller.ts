import { verifyEventPermission } from "../utils/permissions";
import { handleControllerError, HttpError } from "../utils/errors";
import {
  RESERVED_STANDARD_FIELD_NAMES,
  STANDARD_PAGE1_CUSTOM_SORT_OFFSET,
  getStandardFieldRank,
  isProtectedStandardField,
  sanitizeFieldOptions,
  sortFormFields,
} from "../utils/registration-validation";
import type { FastifyRequest, FastifyReply } from "fastify";
import db from "@db";
import { forms } from "@db/schema";
import type {
  FormFieldDefinition,
  FormFieldType,
  FormFieldOptionsConfig,
  VisibilityConditions,
  FieldConditionConfig,
} from "@db/schema";
import { and, eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import type { Database } from "../db/types";

interface CreateFieldBody {
  name: string;
  label: string;
  fieldType: FormFieldType;
  isRequired?: boolean;
  isLocked?: boolean;
  options?: string[] | FormFieldOptionsConfig | null;
  conditions?: VisibilityConditions | FieldConditionConfig | null;
  sortOrder?: number;
  page?: number;
}

type UpdateFieldBody = Partial<CreateFieldBody>;

export const DEFAULT_STANDARD_LOCKED_FIELDS = [
  {
    name: "name",
    label: "Full Name",
    fieldType: "text" as FormFieldType,
    isRequired: true,
    isLocked: true,
    options: null,
    sortOrder: 0,
    page: 1,
  },
  {
    name: "email",
    label: "Email",
    fieldType: "email" as FormFieldType,
    isRequired: true,
    isLocked: true,
    options: null,
    sortOrder: 1,
    page: 1,
  },
];

export async function seedDefaultFormForEvent(
  eventId: string,
  tx?: Database,
): Promise<void> {
  const runner = tx || db;
  const [existingForm] = await runner
    .select()
    .from(forms)
    .where(and(eq(forms.eventId, eventId), eq(forms.type, "registration")));

  const now = new Date().toISOString();

  if (!existingForm) {
    const defaultFields: FormFieldDefinition[] =
      DEFAULT_STANDARD_LOCKED_FIELDS.map((f, idx) => ({
        id: uuidv7(),
        eventId,
        name: f.name,
        label: f.label,
        fieldType: f.fieldType,
        isRequired: true,
        isLocked: true,
        options: null,
        conditions: null,
        sortOrder: idx,
        page: 1,
        createdAt: now,
      }));

    await runner.insert(forms).values({
      eventId,
      type: "registration",
      title: "Registration Form",
      fields: defaultFields,
    });
    return;
  }

  const currentFields: FormFieldDefinition[] = existingForm.fields || [];
  let modified = false;
  const updatedFields = [...currentFields];

  for (const def of DEFAULT_STANDARD_LOCKED_FIELDS) {
    let foundIdx = updatedFields.findIndex(
      (f) => f.name === def.name && f.isLocked === true,
    );
    if (foundIdx === -1) {
      foundIdx = updatedFields.findIndex((f) => f.name === def.name);
    }
    if (foundIdx === -1) {
      updatedFields.push({
        id: uuidv7(),
        eventId,
        name: def.name,
        label: def.label,
        fieldType: def.fieldType,
        isRequired: true,
        isLocked: true,
        options: null,
        conditions: null,
        sortOrder: def.sortOrder,
        page: 1,
        createdAt: now,
      });
      modified = true;
    } else {
      const existing = updatedFields[foundIdx]!;
      if (
        existing.isLocked !== true ||
        existing.isRequired !== true ||
        existing.sortOrder !== def.sortOrder ||
        (existing.page ?? 1) !== 1
      ) {
        updatedFields[foundIdx] = {
          ...existing,
          isLocked: true,
          isRequired: true,
          sortOrder: def.sortOrder,
          page: 1,
        };
        modified = true;
      }
    }
  }

  if (modified) {
    await runner
      .update(forms)
      .set({
        fields: sortFormFields(updatedFields),
        updatedAt: new Date(),
      })
      .where(eq(forms.id, existingForm.id));
  }
}

function isCanonicalPhoneField(field: FormFieldDefinition): boolean {
  return (
    field.name.trim().toLowerCase() === "phone" &&
    field.fieldType === "phone" &&
    (field.page ?? 1) <= 1
  );
}

function normalizeReplacedFormFields(
  rawList: FormFieldDefinition[],
  currentFields: FormFieldDefinition[],
  eventId: string,
): FormFieldDefinition[] {
  const now = new Date().toISOString();
  const baseFields: FormFieldDefinition[] = rawList.map((f, idx) => ({
    id: f.id || uuidv7(),
    eventId,
    name: f.name,
    label: f.label,
    fieldType: f.fieldType,
    isRequired: f.isRequired ?? true,
    isLocked: f.isLocked ?? false,
    options: sanitizeFieldOptions(f.fieldType, f.options),
    conditions: f.conditions ?? null,
    sortOrder: f.sortOrder ?? idx,
    page: Math.max(1, f.page ?? 1),
    createdAt: f.createdAt || now,
  }));

  const protectedLocked = currentFields.filter((f) =>
    isProtectedStandardField(f, currentFields),
  );
  for (const lf of protectedLocked) {
    const alreadyExists = baseFields.some(
      (f) => f.id === lf.id || f.name.trim().toLowerCase() === lf.name.trim().toLowerCase(),
    );
    if (!alreadyExists) {
      baseFields.unshift({ ...lf, isLocked: true, isRequired: true });
    }
  }

  let seenName = false;
  let seenEmail = false;
  let seenPhone = false;
  const pageCustomOffsets = new Map<number, number>();

  const normalized = baseFields.map((f) => {
    const key = f.name.trim().toLowerCase();
    if (key === "name" && !seenName && (f.isLocked === true || f.isLocked !== false)) {
      seenName = true;
      return {
        ...f,
        name: "name",
        fieldType: "text" as FormFieldType,
        isLocked: true,
        isRequired: true,
        options: null,
        sortOrder: 0,
        page: 1,
      };
    }
    if (key === "email" && !seenEmail && (f.isLocked === true || f.isLocked !== false)) {
      seenEmail = true;
      return {
        ...f,
        name: "email",
        fieldType: "email" as FormFieldType,
        isLocked: true,
        isRequired: true,
        options: null,
        sortOrder: 1,
        page: 1,
      };
    }
    if (isCanonicalPhoneField(f) && !seenPhone) {
      seenPhone = true;
      return {
        ...f,
        name: "phone",
        fieldType: "phone" as FormFieldType,
        isLocked: false,
        options: null,
        sortOrder: 2,
        page: 1,
      };
    }

    const page = Math.max(1, f.page ?? 1);
    const minOrder = page === 1 ? STANDARD_PAGE1_CUSTOM_SORT_OFFSET : 0;
    const prevMax = pageCustomOffsets.get(page) ?? minOrder - 1;
    const nextOrder =
      f.sortOrder >= minOrder && f.sortOrder > prevMax
        ? f.sortOrder
        : prevMax + 1;
    pageCustomOffsets.set(page, nextOrder);

    return {
      ...f,
      isLocked: false,
      page,
      sortOrder: nextOrder,
    };
  });

  return sortFormFields(normalized);
}

export const createField = async (
  request: FastifyRequest<{
    Params: { eventId: string };
    Body: CreateFieldBody;
  }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId } = request.params;

    const isOwner = await verifyEventPermission(
      eventId,
      user.id,
      "manage_forms",
    );
    if (!isOwner) {
      return reply
        .status(403)
        .send({ error: "Only the event creator can configure custom forms." });
    }

    const body = request.body;
    const trimmedName = body.name.trim();
    const trimmedLabel = body.label.trim();
    if (!trimmedName || !trimmedLabel) {
      throw new HttpError(400, "Field name and label are required.");
    }

    const nameKey = trimmedName.toLowerCase();
    if (nameKey === "name" || nameKey === "email") {
      throw new HttpError(
        400,
        "Standard fields 'name' and 'email' already exist and cannot be duplicated.",
      );
    }

    let createdField!: FormFieldDefinition;

    await db.transaction(async (tx) => {
      let [existingForm] = await tx
        .select()
        .from(forms)
        .where(and(eq(forms.eventId, eventId), eq(forms.type, "registration")))
        .for("update");

      const preFields = existingForm?.fields || [];
      const hasName = preFields.some((f) => f.name === "name" && f.isLocked !== false);
      const hasEmail = preFields.some((f) => f.name === "email" && f.isLocked !== false);

      if (!existingForm || !hasName || !hasEmail) {
        await seedDefaultFormForEvent(eventId, tx);
        [existingForm] = await tx
          .select()
          .from(forms)
          .where(and(eq(forms.eventId, eventId), eq(forms.type, "registration")))
          .for("update");
      }

      const existingFields = existingForm?.fields || [];

      if (nameKey === "phone") {
        if (existingFields.some((f) => f.name.trim().toLowerCase() === "phone")) {
          throw new HttpError(
            400,
            "Standard field 'phone' already exists on this form.",
          );
        }
        if (body.fieldType !== "phone") {
          throw new HttpError(
            400,
            "Standard field 'phone' must use fieldType 'phone'.",
          );
        }

        createdField = {
          id: uuidv7(),
          eventId,
          name: "phone",
          label: trimmedLabel || "Phone",
          fieldType: "phone",
          isRequired: body.isRequired ?? false,
          isLocked: false,
          options: null,
          conditions: null,
          sortOrder: 2,
          page: 1,
          createdAt: new Date().toISOString(),
        };
      } else {
        const targetPage = Math.max(1, body.page ?? 1);
        const minCustomSortOrder =
          targetPage === 1 ? STANDARD_PAGE1_CUSTOM_SORT_OFFSET : 0;
        const pageCustomFields = existingFields.filter(
          (f) =>
            (f.page ?? 1) === targetPage &&
            getStandardFieldRank(f) >= STANDARD_PAGE1_CUSTOM_SORT_OFFSET,
        );
        const maxCustomSort = pageCustomFields.reduce(
          (max, f) => Math.max(max, f.sortOrder ?? minCustomSortOrder - 1),
          minCustomSortOrder - 1,
        );

        const requestedSort = body.sortOrder;
        const hasValidExplicitSort =
          typeof requestedSort === "number" &&
          requestedSort >= minCustomSortOrder &&
          !existingFields.some(
            (f) =>
              (f.page ?? 1) === targetPage &&
              (f.sortOrder ?? 0) === requestedSort,
          );
        const nextSortOrder = hasValidExplicitSort
          ? requestedSort
          : maxCustomSort + 1;

        createdField = {
          id: uuidv7(),
          eventId,
          name: trimmedName,
          label: trimmedLabel,
          fieldType: body.fieldType,
          isRequired: body.isRequired ?? true,
          isLocked: false,
          options: sanitizeFieldOptions(body.fieldType, body.options),
          conditions: body.conditions ?? null,
          sortOrder: nextSortOrder,
          page: targetPage,
          createdAt: new Date().toISOString(),
        };
      }

      const updatedFields = sortFormFields([...existingFields, createdField]);
      if (existingForm) {
        await tx
          .update(forms)
          .set({
            fields: updatedFields,
            updatedAt: new Date(),
          })
          .where(eq(forms.id, existingForm.id));
      } else {
        await tx.insert(forms).values({
          eventId,
          type: "registration",
          title: "Registration Form",
          fields: updatedFields,
        });
      }
    });

    return reply.status(201).send(createdField);
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const getFields = async (
  request: FastifyRequest<{ Params: { eventId: string } }>,
  reply: FastifyReply,
) => {
  try {
    const { eventId } = request.params;

    let [formRow] = await db
      .select({ fields: forms.fields })
      .from(forms)
      .where(and(eq(forms.eventId, eventId), eq(forms.type, "registration")));

    const hasName = formRow?.fields?.some((f) => f.name === "name" && f.isLocked);
    const hasEmail = formRow?.fields?.some((f) => f.name === "email" && f.isLocked);

    if (!formRow || !hasName || !hasEmail) {
      await seedDefaultFormForEvent(eventId);
      [formRow] = await db
        .select({ fields: forms.fields })
        .from(forms)
        .where(and(eq(forms.eventId, eventId), eq(forms.type, "registration")));
    }

    return reply.send(sortFormFields(formRow?.fields || []));
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ error: "Internal Server Error" });
  }
};

export const updateField = async (
  request: FastifyRequest<{
    Params: { eventId: string; fieldId: string };
    Body: UpdateFieldBody;
  }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId, fieldId } = request.params;
    const body = request.body;

    const isOwner = await verifyEventPermission(
      eventId,
      user.id,
      "manage_forms",
    );
    if (!isOwner) {
      return reply
        .status(403)
        .send({ error: "Only the event creator can modify form fields." });
    }

    let updatedField: FormFieldDefinition | null = null;

    await db.transaction(async (tx) => {
      const [existingForm] = await tx
        .select()
        .from(forms)
        .where(and(eq(forms.eventId, eventId), eq(forms.type, "registration")))
        .for("update");

      if (!existingForm) {
        return;
      }

      const currentFields = existingForm.fields || [];
      const fieldIndex = currentFields.findIndex((f) => f.id === fieldId);
      if (fieldIndex === -1) {
        return;
      }

      const existing = currentFields[fieldIndex]!;
      const isProtected = isProtectedStandardField(existing, currentFields);

      if (isProtected) {
        const pinnedSortOrder =
          existing.name === "name" ? 0 : existing.name === "email" ? 1 : existing.sortOrder;
        updatedField = {
          ...existing,
          ...(body.label !== undefined ? { label: body.label.trim() || existing.label } : {}),
          sortOrder: pinnedSortOrder,
          page: 1,
          options: null,
          isLocked: true,
          isRequired: true,
        };
      } else if (isCanonicalPhoneField(existing)) {
        updatedField = {
          ...existing,
          ...(body.label !== undefined ? { label: body.label.trim() || existing.label } : {}),
          ...(body.isRequired !== undefined ? { isRequired: body.isRequired } : {}),
          name: "phone",
          fieldType: "phone",
          options: null,
          isLocked: false,
          sortOrder: 2,
          page: 1,
        };
      } else {
        if (
          body.name !== undefined &&
          RESERVED_STANDARD_FIELD_NAMES.has(body.name.trim().toLowerCase())
        ) {
          throw new HttpError(
            400,
            "Cannot rename a custom field to a reserved standard field name.",
          );
        }

        const nextPage = Math.max(1, body.page ?? existing.page ?? 1);
        const minSort = nextPage === 1 ? STANDARD_PAGE1_CUSTOM_SORT_OFFSET : 0;
        const rawSort = body.sortOrder ?? existing.sortOrder ?? minSort;
        const nextSortOrder = Math.max(minSort, rawSort);
        const nextFieldType = body.fieldType ?? existing.fieldType;
        const nextOptions = sanitizeFieldOptions(
          nextFieldType,
          body.options !== undefined ? body.options : existing.options,
        );

        updatedField = {
          ...existing,
          ...(body.name !== undefined ? { name: body.name.trim() } : {}),
          ...(body.label !== undefined ? { label: body.label.trim() } : {}),
          fieldType: nextFieldType,
          ...(body.isRequired !== undefined ? { isRequired: body.isRequired } : {}),
          isLocked: false,
          options: nextOptions,
          ...(body.conditions !== undefined ? { conditions: body.conditions } : {}),
          sortOrder: nextSortOrder,
          page: nextPage,
        };
      }

      const updatedFields = [...currentFields];
      updatedFields[fieldIndex] = updatedField;

      await tx
        .update(forms)
        .set({
          fields: sortFormFields(updatedFields),
          updatedAt: new Date(),
        })
        .where(eq(forms.id, existingForm.id));
    });

    if (!updatedField) {
      return reply.status(404).send({ error: "Form field not found" });
    }

    return reply.send(updatedField);
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const deleteField = async (
  request: FastifyRequest<{ Params: { eventId: string; fieldId: string } }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId, fieldId } = request.params;

    const isOwner = await verifyEventPermission(
      eventId,
      user.id,
      "manage_forms",
    );
    if (!isOwner) {
      return reply.status(403).send({ error: "Unauthorized" });
    }

    let found = false;
    let isLocked = false;
    await db.transaction(async (tx) => {
      const [existingForm] = await tx
        .select()
        .from(forms)
        .where(and(eq(forms.eventId, eventId), eq(forms.type, "registration")))
        .for("update");

      if (!existingForm) {
        return;
      }

      const currentFields = existingForm.fields || [];
      const fieldIndex = currentFields.findIndex((f) => f.id === fieldId);
      if (fieldIndex === -1) {
        return;
      }
      found = true;
      const targetField = currentFields[fieldIndex]!;
      if (isProtectedStandardField(targetField, currentFields)) {
        isLocked = true;
        return;
      }
      const updatedFields = currentFields.filter((f) => f.id !== fieldId);

      await tx
        .update(forms)
        .set({
          fields: sortFormFields(updatedFields),
          updatedAt: new Date(),
        })
        .where(eq(forms.id, existingForm.id));
    });

    if (isLocked) {
      return reply
        .status(400)
        .send({ error: "Locked form fields cannot be removed." });
    }

    if (!found) {
      return reply.status(404).send({ error: "Form field not found" });
    }

    return reply.send({ message: "Form field successfully deleted." });
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const deletePage = async (
  request: FastifyRequest<{ Params: { eventId: string; pageNum: number } }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId, pageNum } = request.params;

    const isOwner = await verifyEventPermission(
      eventId,
      user.id,
      "manage_forms",
    );
    if (!isOwner) {
      return reply.status(403).send({ error: "Unauthorized" });
    }

    const pageInt = Number(pageNum);
    let isLockedPage = false;

    await db.transaction(async (tx) => {
      const [existingForm] = await tx
        .select()
        .from(forms)
        .where(and(eq(forms.eventId, eventId), eq(forms.type, "registration")))
        .for("update");

      if (!existingForm) {
        return;
      }

      const currentFields = existingForm.fields || [];
      const hasLockedOnPage = currentFields.some(
        (f) =>
          (f.page ?? 1) === pageInt &&
          isProtectedStandardField(f, currentFields),
      );

      if (hasLockedOnPage) {
        isLockedPage = true;
        return;
      }

      const updatedFields = currentFields
        .filter((f) => f.page !== pageInt)
        .map((f) => (f.page > pageInt ? { ...f, page: f.page - 1 } : f));

      await tx
        .update(forms)
        .set({
          fields: sortFormFields(updatedFields),
          updatedAt: new Date(),
        })
        .where(eq(forms.id, existingForm.id));
    });

    if (isLockedPage) {
      return reply
        .status(400)
        .send({ error: "Cannot delete a page containing locked form fields." });
    }

    return reply.send({
      message: `Page ${pageNum} successfully deleted and subsequent pages shifted.`,
    });
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};

export const replaceFormFields = async (
  request: FastifyRequest<{
    Params: { eventId: string };
    Body: FormFieldDefinition[] | { fields: FormFieldDefinition[] };
  }>,
  reply: FastifyReply,
) => {
  try {
    await request.jwtVerify();
    const user = request.user as { id: string };
    const { eventId } = request.params;

    const isOwner = await verifyEventPermission(
      eventId,
      user.id,
      "manage_forms",
    );
    if (!isOwner) {
      return reply.status(403).send({ error: "Unauthorized" });
    }

    const rawList = Array.isArray(request.body)
      ? request.body
      : request.body.fields || [];

    let finalFields: FormFieldDefinition[] = [];

    await db.transaction(async (tx) => {
      const [existingForm] = await tx
        .select({ id: forms.id, fields: forms.fields })
        .from(forms)
        .where(and(eq(forms.eventId, eventId), eq(forms.type, "registration")))
        .for("update");

      const currentFields = existingForm?.fields || [];
      finalFields = normalizeReplacedFormFields(rawList, currentFields, eventId);

      if (existingForm) {
        await tx
          .update(forms)
          .set({
            fields: finalFields,
            updatedAt: new Date(),
          })
          .where(eq(forms.id, existingForm.id));
      } else {
        await tx.insert(forms).values({
          eventId,
          type: "registration",
          title: "Registration Form",
          fields: finalFields,
        });
      }
    });

    return reply.send(finalFields);
  } catch (error) {
    return handleControllerError(request, reply, error);
  }
};
