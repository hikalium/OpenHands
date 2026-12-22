import { useCallback } from "react";
import {
  useIsMutating,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { stampActiveLlmProfile } from "#/hooks/chat/record-model-switch-message";
import { invalidateConversationQueries } from "#/hooks/mutation/conversation-mutation-utils";
import { CONVERSATION_CONFIGURATION_QUERY_KEYS } from "#/hooks/query/query-keys";
import AgentProfilesService, {
  type AgentProfileSummary,
} from "#/api/agent-profiles-service/agent-profiles-service.api";
import { getStoredConversationMetadata } from "#/api/conversation-metadata-store";
import { useNavigation } from "#/context/navigation-context";
import { useAgentProfiles } from "#/hooks/query/use-agent-profiles";
import { useIsProjectAgentProfile } from "#/hooks/use-project-profiles";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import {
  CREATE_CONVERSATION_MUTATION_KEY,
  useCreateConversation,
  type CreateConversationVariables,
} from "#/hooks/mutation/use-create-conversation";
import {
  useActivateAgentProfile,
  ACTIVATE_AGENT_PROFILE_MUTATION_KEY,
} from "#/hooks/mutation/use-activate-agent-profile";
import { useAgentProfileAvailability } from "#/hooks/use-agent-profile-availability";
import { useModelStore } from "#/stores/model-store";

export interface ChatInputProfileState {
  profiles: AgentProfileSummary[];
  currentProfileId: string | null;
  currentProfileName: string | null;
  isInConversation: boolean;
  isLoading: boolean;
  isSwitching: boolean;
  isAvailable: boolean;
  selectProfile: (profile: AgentProfileSummary, inPlace?: boolean) => void;
}

export function useChatInputProfileState(): ChatInputProfileState {
  const { conversationId, navigate } = useNavigation();
  const isAvailable = useAgentProfileAvailability();
  const { data: conversation, isLoading: isLoadingConversation } =
    useActiveConversation();
  const { data: agentProfiles, isLoading: isLoadingProfiles } =
    useAgentProfiles({ enabled: isAvailable });
  const createConversation = useCreateConversation();
  const queryClient = useQueryClient();
  const { mutate: switchAgent, isPending: switchingAgent } = useMutation({
    mutationKey: ["switch-agent-profile", conversationId],
    mutationFn: ({
      id,
      profileId,
    }: {
      id: string;
      profileId: string;
      model?: string | null;
    }) => AgentProfilesService.switchAgent(id, profileId),
    onSuccess: (_, { id, model }) => {
      if (model) stampActiveLlmProfile(id, model);
      invalidateConversationQueries(queryClient, id);
      queryClient.invalidateQueries({
        queryKey: CONVERSATION_CONFIGURATION_QUERY_KEYS.modelRouterAll,
      });
      queryClient.invalidateQueries({
        queryKey: [
          ...CONVERSATION_CONFIGURATION_QUERY_KEYS.llmSessionRuntimeAll,
          id,
        ],
      });
    },
  });
  const activateProfile = useActivateAgentProfile();
  const activatingProfiles = useIsMutating({
    mutationKey: ACTIVATE_AGENT_PROFILE_MUTATION_KEY,
  });
  const creatingConversations = useIsMutating({
    mutationKey: CREATE_CONVERSATION_MUTATION_KEY,
  });
  const isTaskRoute = conversationId?.startsWith("task-") ?? false;
  const isSwitching =
    isTaskRoute ||
    switchingAgent ||
    activatingProfiles > 0 ||
    creatingConversations > 0;

  const isProjectAgentProfile = useIsProjectAgentProfile();
  const allProfiles = agentProfiles?.profiles ?? [];
  // A project's coordinator and worker profiles are not for normal
  // conversations, but a conversation that runs one still names it.
  const profiles = allProfiles.filter(
    (profile) => !isProjectAgentProfile(profile),
  );
  const isInConversation = Boolean(conversationId);
  const currentProfileId = isInConversation
    ? (conversation?.launched_agent_profile?.agent_profile_id ??
      agentProfiles?.active_agent_profile_id ??
      null)
    : (agentProfiles?.active_agent_profile_id ?? null);
  const currentProfileName =
    allProfiles.find((p) => p.id != null && p.id === currentProfileId)?.name ??
    null;

  const selectProfile = useCallback(
    (profile: AgentProfileSummary, inPlace = false) => {
      if (isTaskRoute || !profile.id || profile.id === currentProfileId) return;
      if (!isInConversation) {
        useModelStore.getState().setHomeReasoningSelection(null);
        activateProfile.mutate(profile.id);
        return;
      }

      if (inPlace) {
        if (conversationId && profile.agent_kind === "openhands") {
          switchAgent({
            id: conversationId,
            profileId: profile.id,
            model: profile.llm_profile_ref,
          });
        }
        return;
      }
      const metadata = conversationId
        ? getStoredConversationMetadata(conversationId)
        : null;
      const variables: CreateConversationVariables = {
        agentProfileId: profile.id,
        entryPoint: "blank_conversation_profile_picker",
      };
      if (conversation?.selected_repository) {
        variables.repository = {
          name: conversation.selected_repository,
          gitProvider: conversation.git_provider ?? "github",
          branch: conversation.selected_branch ?? undefined,
        };
      }
      if (conversation?.selected_workspace) {
        variables.workingDir = conversation.selected_workspace;
        variables.workspaceMode = metadata?.workspace_mode ?? "local_repo";
      } else if (metadata?.workspace_mode === "docker_container") {
        variables.workspaceMode = "docker_container";
      }
      if (metadata?.plugins?.length) {
        variables.plugins = metadata.plugins;
      }

      // mutateAsync, not mutate-scoped callbacks: this hook lives inside the
      // tools-menu content, which unmounts as soon as a profile is picked, and
      // React Query drops mutate-scoped callbacks on unmount — the replacement
      // conversation would be created without ever navigating to it. The
      // promise (and the navigate closure) survive the unmount. Errors are
      // already surfaced by the global mutation toast; swallow the rejection.
      createConversation
        .mutateAsync(variables)
        .then((data) => navigate(`/conversations/${data.conversation_id}`))
        .catch(() => {});
    },
    [
      activateProfile,
      conversation,
      conversationId,
      createConversation,
      currentProfileId,
      isInConversation,
      isTaskRoute,
      navigate,
      switchAgent,
    ],
  );

  return {
    profiles,
    currentProfileId,
    currentProfileName,
    isInConversation,
    isLoading:
      (isAvailable && isLoadingProfiles) ||
      isTaskRoute ||
      (isInConversation && isLoadingConversation),
    isSwitching,
    isAvailable,
    selectProfile,
  };
}
