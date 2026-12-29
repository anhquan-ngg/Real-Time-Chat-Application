import User from '../models/UserModel.js';
import jwt from 'jsonwebtoken';
import {compare} from 'bcrypt';
import {unlinkSync, existsSync} from "fs";
import {rename, unlink} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {extname} from "node:path";
import {disconnectSession} from '../socket.js';
import {verifySession} from '../middlewares/AuthMiddleware.js';

const sessionCookie = { httpOnly: true, secure: true, sameSite: 'none', path: '/' };

const maxAge = 3 * 24 * 60 * 60 * 1000;

const createToken = (email, userId) => {
    return jwt.sign({email, userId}, process.env.JWT_KEY, {expiresIn: maxAge / 1000, jwtid: randomUUID()});
}

export const signup = async (req, res, next) => {
    try {
        const {email, password} = req.body;
        if (!email || !password){
            return res.status(400).send("Email and password are required");
        }

        const user = await new User({email, password});
        await user.save();
        res.cookie("jwt", createToken(email, user.id),{
            maxAge,
            ...sessionCookie,
        });
        return res.status(201).json({
            user: {
                id: user.id,
                email: user.email,
                profileSetup: user.profileSetup,
            },
        });
    } catch (error) {
        console.log({error});
        return res.status(500).send("Internal Server Error");
    }
};

export const login = async (req, res, next) => {
    try {
        const {email, password} = req.body;
        if (!email || !password){
            return res.status(400).send("Email and password are required");
        }
        const user = await User.findOne({email});
        if (!user){
            return res.status(404).send("User with the given email not found");
        }
        const auth = await compare(password, user.password);
        if (!auth){
            return res.status(400).send("Password is incorrect");
        }

        res.cookie("jwt", createToken(email, user.id), {
            maxAge,
            ...sessionCookie,
        });
        return res.json({
            user: {
                id: user.id,
                email: user.email,
                profileSetup: user.profileSetup,
                firstName: user.firstName,
                lastName: user.lastName,
                image: user.image,
                color: user.color,
            },
        });
    } catch (error) {
        console.log({error});
        return res.status(500).send("Internal Server Error");
    }
}

export const getUserInfo = async (req, res, next) => {
    try {
        const userData = await User.findById(req.userId);
        if (!userData) return res.status(404).send("User with the given id not found");
        
        return res.status(200).json({
            id: userData.id,
            email: userData.email,
            profileSetup: userData.profileSetup,
            firstName: userData.firstName,
            lastName: userData.lastName,
            image: userData.image,
            color: userData.color,
        })
    } catch (error) {
        console.log({error});
        return res.status(500).send("Internal Server Error");
    }
}

export const updateProfile = async (req, res, next) => {
    try {
        const {userId} = req;
        const {firstName, lastName, color} = req.body;
        
        if (!firstName || !lastName || color == undefined){
            return res.status(400).send("Firstname lastname and color are required");
        }

        const userData = await User.findByIdAndUpdate(
            userId, 
            {
                firstName,
                lastName,
                color,
                profileSetup: true,
            },
            {new: true, runValidators: true}
        )

        return res.status(200).json({
            id: userData.id,
            email: userData.email,
            profileSetup: userData.profileSetup,
            firstName: userData.firstName,
            lastName: userData.lastName,
            image: userData.image,
            color: userData.color,
        })
    } catch (error) {
        console.log({error});
        return res.status(500).send("Internal Server Error");
    }
}

const profileImageDirectory = "uploads/profiles/";

const cleanProfileImage = async (image) => {
    if (typeof image !== "string" || !image.startsWith(profileImageDirectory)) return;
    const name = image.slice(profileImageDirectory.length);
    if (!name || name === "." || name === ".." || /[/\\:\x00-\x1f]/.test(name)) return;
    try {
        await unlink(image);
    } catch (error) {
        if (error.code !== "ENOENT") console.warn("Profile image cleanup failed", error.code);
    }
};

export const addProfileImage = async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).send("File is required");
        }

        const extension = extname(req.file.originalname);
        const fileName = profileImageDirectory + randomUUID() + (/^\.[a-z0-9]{1,10}$/i.test(extension) ? extension : "");
        await rename(req.file.path, fileName);

        // The atomic update returns the exact image it replaced, even with concurrent uploads.
        const previousUser = await User.findByIdAndUpdate(
            req.userId,
            {$set: {image: fileName}},
            {new: false, runValidators: true},
        );
        if (!previousUser) {
            await cleanProfileImage(fileName);
            return res.status(404).send("User not found");
        }

        await cleanProfileImage(previousUser.image);
        return res.status(200).json({image: fileName});
    } catch (error) {
        console.log({error});
        return res.status(500).send("Internal Server Error");
    }
}

export const removeProfileImage = async (req, res, next) => {
    try {
        const {userId} = req;
        const user = await User.findById(userId);

        if (!user){
            return res.status(404).send("User not found");
        }

        if (user.image && existsSync(user.image)){
            unlinkSync(user.image);
        }
        user.image = null;
        await user.save();
        
        return res.status(200).send("Profile image removed successfully");
    } catch (error) {
        console.log({error});
        return res.status(500).send("Internal Server Error");
    }
}

export const logout = async (req, res, next) => {
    try {
        let session;
        try { session = verifySession(req.cookies?.jwt); } catch { /* Cookie can already be expired. */ }
        if (session && disconnectSession(req.cookies.jwt)) {
            try { await req.app.locals.endLoginCall?.(session.userId, session.key); }
            catch { console.warn('Logged-out call cleanup pending'); }
        }
        res.clearCookie('jwt', sessionCookie);

        return res.status(200).send("Logout successfully");
    } catch (error) {
        console.log({error});
        return res.status(500).send("Internal Server Error");
    }
}