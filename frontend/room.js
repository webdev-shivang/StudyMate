
(() => {
    const elements = {
        status: document.getElementById("room-status-badge"),
        entryState: document.getElementById("room-entry-state"),
        detailsState: document.getElementById("room-details-state"),
        createButton: document.getElementById("create-room-button"),
        joinForm: document.getElementById("join-room-form"),
        joinInput: document.getElementById("room-invite-input"),
        joinButton: document.getElementById("join-room-button"),
        inviteCode: document.getElementById("room-invite-code"),
        members: document.getElementById("room-members-list"),
        copyButton: document.getElementById("copy-room-code-button"),
        shareButton: document.getElementById("share-room-button"),
        error: document.getElementById("room-error"),
        feedback: document.getElementById("room-feedback")
    };

    let currentUser = null;
    let currentRoom = null;
    let loading = false;

    window.studyMateRoom = undefined;

    function publishRoomState(room) {
        window.studyMateRoom = room || null;

        window.dispatchEvent(new CustomEvent(
            "studymate:room-state-changed",
            { detail: { room: window.studyMateRoom } }
        ));
    }

    function setMessage(element, message) {
        element.textContent = message;
    }

    function setLoading(isLoading) {
        loading = isLoading;

        elements.createButton.disabled = isLoading;
        elements.joinButton.disabled = isLoading;
        elements.joinInput.disabled = isLoading;

        elements.createButton.textContent = isLoading
            ? "Please wait..."
            : "Create Room";

        elements.joinButton.textContent = isLoading
            ? "Please wait..."
            : "Join Room";
    }

    function showEntryState() {
        currentRoom = null;
        publishRoomState(null);

        elements.entryState.hidden = false;
        elements.detailsState.hidden = true;
        elements.status.textContent = "No room";
    }

    function showDetailsState() {
        elements.entryState.hidden = true;
        elements.detailsState.hidden = false;
        elements.status.textContent = "Room active";
    }

    function renderMembers(members) {
        elements.members.replaceChildren();

        members.forEach(member => {
            const memberElement = document.createElement("div");
            const nameElement = document.createElement("strong");
            const emailElement = document.createElement("p");

            const isCurrentUser =
                String(member._id) === String(currentUser.id);

            nameElement.textContent = member.displayName +
                (isCurrentUser ? " (You)" : "");

            emailElement.textContent = member.email || "";

            memberElement.className = "room-member";
            memberElement.append(nameElement, emailElement);

            elements.members.appendChild(memberElement);
        });

        const countElement = document.createElement("p");

        countElement.className = "room-member-count";
        countElement.textContent =
            `${members.length}/2 members`;

        elements.members.appendChild(countElement);
    }

    function renderRoom(room) {
        currentRoom = room;
        publishRoomState(room);

        elements.inviteCode.textContent = room.inviteCode;
        renderMembers(room.members || []);

        showDetailsState();
    }

    async function loadRoom() {
        const generation = window.studyMateAuthGeneration;

        try {
            setMessage(elements.error, "");

            const response = await window.api.get("/rooms/me");

            if (
                generation !== window.studyMateAuthGeneration ||
                !currentUser
            ) return;

            if(!response.room){
                showEntryState();
                return;
            }
            renderRoom(response.room);
        } catch (error) {
            if (
                generation !== window.studyMateAuthGeneration ||
                !currentUser
            ) return;

            if (error.message.includes("do not belong to a study room")) {
                showEntryState();
                return;
            }

            elements.status.textContent = "Unavailable";
            setMessage(elements.error, error.message);
        }
    }

    async function connectRoomSocket() {
        try {
            await window.joinStudyMateRoom();
        } catch (error) {
            console.error("Room socket initialization failed:", error);

            setMessage(
                elements.error,
                "Room is active, but real-time connection could not be established."
            );
        }
    }

    async function createRoom() {
        if (loading) return;

        setLoading(true);
        setMessage(elements.error, "");
        setMessage(elements.feedback, "");

        try {
            await window.api.post("/rooms", {});

            await connectRoomSocket();
            await loadRoom();

            setMessage(
                elements.feedback,
                "Study room created successfully."
            );
        } catch (error) {
            setMessage(elements.error, error.message);
        } finally {
            setLoading(false);
        }
    }

    async function joinRoom(event) {
        event.preventDefault();

        if (loading) return;

        const inviteCode = elements.joinInput.value
            .trim()
            .toUpperCase();

        if (!inviteCode) return;

        setLoading(true);
        setMessage(elements.error, "");
        setMessage(elements.feedback, "");

        try {
            await window.api.post("/rooms/join", { inviteCode });

            elements.joinInput.value = "";

            await connectRoomSocket();
            await loadRoom();

            setMessage(
                elements.feedback,
                "You joined the study room successfully."
            );
        } catch (error) {
            setMessage(elements.error, error.message);
        } finally {
            setLoading(false);
        }
    }

    async function copyInviteCode() {
        if (!currentRoom) return;

        const code = currentRoom.inviteCode;

        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(code);
            } else {
                const temporaryInput = document.createElement("textarea");

                temporaryInput.value = code;
                temporaryInput.style.position = "fixed";
                temporaryInput.style.opacity = "0";

                document.body.appendChild(temporaryInput);
                temporaryInput.select();

                const copied = document.execCommand("copy");
                temporaryInput.remove();

                if (!copied) {
                    throw new Error("Clipboard access unavailable.");
                }
            }

            setMessage(elements.feedback, "Invite code copied.");
        } catch (error) {
            setMessage(
                elements.error,
                "Could not copy the invite code. Please copy it manually."
            );
        }
    }

    async function shareInviteCode() {
        if (!currentRoom) return;

        const code = currentRoom.inviteCode;
        const shareData = {
            title: "Join my StudyMate room",
            text: `Join my StudyMate study room using invite code: ${code}`
        };

        try {
            if (navigator.share) {
                await navigator.share(shareData);
                setMessage(elements.feedback, "Invite shared.");
            } else {
                await copyInviteCode();
            }
        } catch (error) {
            if (error.name !== "AbortError") {
                setMessage(
                    elements.error,
                    "Unable to share the invite code."
                );
            }
        }
    }

    function handleAuthentication(event) {
        currentUser = event.detail;
        currentRoom = null;

        elements.status.textContent = "Checking room...";
        elements.entryState.hidden = true;
        elements.detailsState.hidden = true;

        setMessage(elements.error, "");
        setMessage(elements.feedback, "");

        loadRoom();
    }

    function handleLogout() {
        currentUser = null;
        currentRoom = null;
        publishRoomState(undefined);

        elements.entryState.hidden = true;
        elements.detailsState.hidden = true;
        elements.status.textContent = "Not connected";

        setMessage(elements.error, "");
        setMessage(elements.feedback, "");
    }

    elements.createButton.addEventListener("click", createRoom);
    elements.joinForm.addEventListener("submit", joinRoom);
    elements.copyButton.addEventListener("click", copyInviteCode);
    elements.shareButton.addEventListener("click", shareInviteCode);

    window.addEventListener(
        "studymate:authenticated",
        handleAuthentication
    );

    window.addEventListener(
        "studymate:logged-out",
        handleLogout
    );

    window.addEventListener(
        "studymate:room-members-updated",
        (event) => {
            if (
                !currentUser ||
                !currentRoom ||
                String(currentRoom._id) !== String(event.detail?.roomId)
            ) return;

            loadRoom();
        }
    );
    

    // Support an already-restored authenticated session.
    const savedUser = sessionStorage.getItem("user");

    if (savedUser && sessionStorage.getItem("token")) {
        try {
            handleAuthentication({
                detail: JSON.parse(savedUser)
            });
        } catch (error) {
            handleLogout();
        }
    }
})();