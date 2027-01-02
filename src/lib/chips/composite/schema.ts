import { combinedOctaveRange } from '../../utils/octave-range';
import type {
	ChipField,
	ChipSchema,
	ChipSchemaPart,
	VirtualChannelRoleDefinition
} from '../base/schema';

type FieldGroup = 'fields' | 'globalFields';

function placeParts(
	parts: readonly Pick<ChipSchemaPart, 'role' | 'schema'>[]
): readonly ChipSchemaPart[] {
	let firstChannel = 0;
	return parts.map(({ role, schema }) => {
		const part = { role, schema, firstChannel };
		firstChannel += schema.channelLabels.length;
		return part;
	});
}

function mergeFields(
	parts: readonly ChipSchemaPart[],
	group: FieldGroup
): Record<string, ChipField> {
	const merged: Record<string, ChipField> = {};
	for (const { schema } of parts) {
		for (const [key, field] of Object.entries(schema[group] ?? {})) merged[key] ??= field;
	}
	return merged;
}

function templateFieldKeys(template = ''): string[] {
	return [...template.matchAll(/\{(\w+)\}/g)].map(([, key]) => key!);
}

function anchorGlobals({ schema, firstChannel }: ChipSchemaPart) {
	return (
		schema.globalAnchors?.map(({ field, beforeChannel }) => ({
			field,
			beforeChannel: beforeChannel + firstChannel
		})) ??
		templateFieldKeys(schema.globalTemplate).map((field) => ({
			field,
			beforeChannel: firstChannel
		}))
	);
}

function placeTemplates(parts: readonly ChipSchemaPart[]): Record<number, string> {
	return Object.fromEntries(
		parts.flatMap(({ schema, firstChannel }) =>
			schema.channelLabels.map((_, channel) => [
				firstChannel + channel,
				schema.channelTemplates?.[channel] ?? schema.template
			])
		)
	);
}

function placeRoles({ schema, firstChannel }: ChipSchemaPart): VirtualChannelRoleDefinition[] {
	const partChannels = schema.channelLabels.map((_, channel) => channel);
	return (schema.virtualChannelRoles ?? []).map((role) => ({
		...role,
		channels: (role.channels ?? partChannels).map((channel) => channel + firstChannel)
	}));
}

export function composeChipSchema(
	chipType: string,
	sources: readonly Pick<ChipSchemaPart, 'role' | 'schema'>[]
): ChipSchema {
	const parts = placeParts(sources);
	const roles = parts.flatMap(placeRoles);
	return {
		chipType,
		parts,
		template: parts[0]!.schema.template,
		channelTemplates: placeTemplates(parts),
		fields: mergeFields(parts, 'fields'),
		globalFields: mergeFields(parts, 'globalFields'),
		globalAnchors: parts.flatMap(anchorGlobals),
		globalColumnLabels: Object.assign(
			{},
			...parts.map(({ schema }) => schema.globalColumnLabels ?? {})
		),
		channelLabels: parts.flatMap(({ schema }) => schema.channelLabels),
		get octaveRange() {
			return combinedOctaveRange(parts.map(({ schema }) => schema.octaveRange));
		},
		...(roles.length > 0 ? { virtualChannelRoles: roles } : {})
	};
}

export function recomposeChipSchema(
	schema: ChipSchema,
	partSchemas: readonly ChipSchema[]
): ChipSchema {
	const parts = schema.parts ?? [];
	if (parts.every((part, index) => part.schema === partSchemas[index])) return schema;
	return composeChipSchema(
		schema.chipType,
		parts.map(({ role }, index) => ({ role, schema: partSchemas[index]! }))
	);
}
