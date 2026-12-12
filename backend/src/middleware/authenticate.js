import { clerkClient } from "@clerk/express";
import { verifyToken } from "@clerk/backend";
import User from "../models/User.js";

export function authenticateUser() {
  return async (req, res, next) => {
    let userId = null;

    // Try Authorization header (Bearer token)
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      try {
        const token = authHeader.substring(7);
        const payload = await verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY });
        if (payload?.sub) {
          userId = payload.sub;
        }
      } catch (error) {
        console.error("Failed to verify Authorization header token:", error?.message);
      }
    }

    if (!userId) {
      return res.status(401).json({ success: false, error: "Authentication required." });
    }

    try {
      let user = await User.findOne({ clerkId: userId });
      let profileOnInsert = {};
      if (!user) {
        const profile = await clerkClient.users.getUser(userId);
        const primaryEmail = profile.emailAddresses?.find(
          (address) => address.id === profile.primaryEmailAddressId,
        );
        profileOnInsert = {
          firstName: profile.firstName || "",
          lastName: profile.lastName || "",
          email: primaryEmail?.emailAddress || "",
          imageUrl: profile.imageUrl || "",
        };
      }
      user = await User.findOneAndUpdate(
        { clerkId: userId },
        { $setOnInsert: { clerkId: userId, ...profileOnInsert } },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
      );
      req.authenticatedUser = { clerkId: userId, userId: user._id };
      return next();
    } catch (error) {
      console.error("Authentication profile sync failed", safeErrorCode(error));
      return res.status(503).json({ success: false, error: "Unable to verify account profile." });
    }
  };
}

function safeErrorCode(error) {
  return /^[A-Za-z0-9_-]{1,60}$/.test(error?.code || "") ? error.code : "PROFILE_SYNC_ERROR";
}
