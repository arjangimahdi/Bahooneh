import { create } from "zustand";
import { track } from "@/utils/monitor/track";
import { ownsForInterests, WIZARD_STEPS } from "./options";
import type {
    Interest,
    Owns,
    Relationship,
    StepErrors,
    TargetDraft,
    WizardDraft,
    WizardState,
    WizardStepId,
    WizardStore,
} from "./types";
import { stepSchemas, wizardSchema } from "./schema";
import type { TKey } from "@/i18n";
import { createJSONStorage, persist } from "zustand/middleware";

export const emptyDraft: WizardDraft = {
    target: {
        ageRange: null,
        gender: null,
        relationship: null,
        freeText: "",
    },
    occasion: {
        occasion: null,
        vibe: [],
        situation: null,
        preference: null,
        freeText: "",
    },
    interests: {
        interests: [],
        habits: [],
        footballTeam: "",
        freeText: "",
    },
    antiPrefs: {
        dislikes: [],
        allergies: [],
        alreadyOwns: [],
        freeText: "",
    },
    budget: {
        min: null,
        max: null,
        preset: null,
    },
};

const LAST_STEP_INDEX = WIZARD_STEPS.length - 1;

const clampStep = (index: number) => Math.min(Math.max(index, 0), LAST_STEP_INDEX);

const pruneAlreadyOwns = (alreadyOwns: Owns[], interests: Interest[]) => {
    const allowed = new Set(ownsForInterests(interests));
    return alreadyOwns.filter((id) => allowed.has(id));
};

const getStepErrors = (draft: WizardDraft, stepId: WizardStepId): StepErrors => {
    const schema = stepSchemas[stepId];
    if (!schema) return {};
    const result = schema.safeParse(draft[stepId]);
    if (result.success) return {};
    return Object.fromEntries(result.error.issues.map((issue) => [issue.path.join("."), issue.message as TKey]));
};

export const useWizardStore = create<WizardStore>()(
    persist(
        (set, get) => ({
            currentStepIndex: 0,
            draft: emptyDraft,
            errors: {},

            setStep: (stepIndex) => set({ currentStepIndex: clampStep(stepIndex) }),

            validateStep: (stepId) => {
                const stepErrors = getStepErrors(get().draft, stepId);
                set((state) => ({ errors: { ...state.errors, [stepId]: stepErrors } }));
                return Object.keys(stepErrors).length === 0;
            },

            next: () => {
                const { currentStepIndex, validateStep } = get();
                const step = WIZARD_STEPS[currentStepIndex];
                if (!validateStep(step) || currentStepIndex === LAST_STEP_INDEX) return;
                track("wizard_step_completed", { step });
                set({ currentStepIndex: clampStep(currentStepIndex + 1) });
            },

            validateAll: () => {
                const { draft, validateStep } = get();
                const firstInvalidIndex = WIZARD_STEPS.findIndex((stepId) => !validateStep(stepId));
                if (firstInvalidIndex !== -1) {
                    set({ currentStepIndex: firstInvalidIndex });
                    return null;
                }
                const result = wizardSchema.safeParse(draft);
                return result.success ? result.data : null;
            },

            prev: () => set((state) => ({ currentStepIndex: clampStep(state.currentStepIndex - 1) })),

            reset: () => set({ currentStepIndex: 0, draft: emptyDraft, errors: {} }),

            setStepDraft: (stepId, stepDraft) =>
                set((state) => {
                    const draft: WizardDraft = {
                        ...state.draft,
                        [stepId]: { ...state.draft[stepId], ...stepDraft },
                    };

                    if (stepId === "interests") {
                        draft.antiPrefs = {
                            ...draft.antiPrefs,
                            alreadyOwns: pruneAlreadyOwns(draft.antiPrefs.alreadyOwns, draft.interests.interests),
                        };
                        if (!draft.interests.habits.includes("football")) {
                            draft.interests = { ...draft.interests, footballTeam: "" };
                        }
                    }

                    return { draft, errors: { ...state.errors, [stepId]: {} } };
                }),
        }),
        {
            name: "byadet-wizard",
            version: 4,
            storage: createJSONStorage(() => sessionStorage),
            migrate: (persisted, version) => {
                const state = persisted as Pick<WizardState, "draft" | "currentStepIndex">;
                if (version === 2) {
                    const { relationships, ...target } = state.draft.target as TargetDraft & {
                        relationships?: Relationship[];
                    };
                    state.draft = {
                        ...state.draft,
                        target: { ...target, relationship: relationships?.[0] ?? null },
                    };
                }
                if (version < 4) {
                    state.draft = {
                        ...state.draft,
                        occasion: { ...emptyDraft.occasion, ...state.draft.occasion },
                        interests: { ...emptyDraft.interests, ...state.draft.interests },
                    };
                }
                return state;
            },
            partialize: (state) => ({
                draft: state.draft,
                currentStepIndex: state.currentStepIndex,
            }),
        }
    )
);

export const useCurrentStepId = () => useWizardStore((state) => WIZARD_STEPS[state.currentStepIndex]);

export const useStepDraft = <S extends WizardStepId>(stepId: S) => {
    const draft = useWizardStore((state) => state.draft[stepId]);
    const setStepDraft = useWizardStore((state) => state.setStepDraft);
    const patch = (stepDraft: Partial<WizardDraft[S]>) => setStepDraft(stepId, stepDraft);
    return [draft, patch] as const;
};

const NO_ERRORS: StepErrors = {};

export const useStepErrors = (stepId: WizardStepId) => useWizardStore((state) => state.errors[stepId] ?? NO_ERRORS);
