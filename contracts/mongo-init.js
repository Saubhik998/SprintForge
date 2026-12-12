// Run against sprintforge_dev only; application also creates these indexes.
const d = db.getSiblingDB("sprintforge_dev");
d.users.createIndex({emailNormalized:1},{unique:true,name:"ux_user_email"});
d.sessions.createIndex({tokenHash:1},{unique:true,name:"ux_session_token"});
d.sessions.createIndex({expiresAt:1},{expireAfterSeconds:0,name:"ttl_session"});
d.sessions.createIndex({userId:1},{name:"ix_session_user"});
d.workspaces.createIndex({"members.userId":1,archived:1},{name:"ix_workspace_members"});
