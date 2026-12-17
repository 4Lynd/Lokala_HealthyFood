// File ini di-generate otomatis oleh `pnpm --filter @lokala/web generate:api`.
// Jangan edit manual.

export interface paths {
    "/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Health check */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description API sehat */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            ok: boolean;
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/register": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Registrasi akun user baru */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        /** Format: email */
                        email: string;
                        password: string;
                    };
                };
            };
            responses: {
                /** @description Akun berhasil dibuat */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            accessToken: string;
                            refreshToken: string;
                            accessTokenExpiresIn: number;
                            user: {
                                id: string;
                                /** Format: email */
                                email: string;
                                /** @enum {string} */
                                role: "ADMIN" | "CHEF" | "COURIER" | "USER";
                                isActive: boolean;
                                createdAt: string;
                                name?: string | null;
                                birthDate?: string | null;
                                /** @enum {string|null} */
                                gender?: "MALE" | "FEMALE" | null;
                                phone?: string | null;
                                profileCompleted?: boolean;
                                hasAddress?: boolean;
                            };
                        };
                    };
                };
                /** @description Input tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Email sudah terdaftar */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Terlalu banyak percobaan registrasi */
                429: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Login dengan email dan password */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        /** Format: email */
                        email: string;
                        password: string;
                    };
                };
            };
            responses: {
                /** @description Login berhasil */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            accessToken: string;
                            refreshToken: string;
                            accessTokenExpiresIn: number;
                            user: {
                                id: string;
                                /** Format: email */
                                email: string;
                                /** @enum {string} */
                                role: "ADMIN" | "CHEF" | "COURIER" | "USER";
                                isActive: boolean;
                                createdAt: string;
                                name?: string | null;
                                birthDate?: string | null;
                                /** @enum {string|null} */
                                gender?: "MALE" | "FEMALE" | null;
                                phone?: string | null;
                                profileCompleted?: boolean;
                                hasAddress?: boolean;
                            };
                        };
                    };
                };
                /** @description Input tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Email/password salah atau akun tidak aktif */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Terlalu banyak percobaan login */
                429: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/google": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Masuk atau daftar pelanggan menggunakan Google OAuth ID Token */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        idToken: string;
                    };
                };
            };
            responses: {
                /** @description Autentikasi Google berhasil */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            accessToken: string;
                            refreshToken: string;
                            accessTokenExpiresIn: number;
                            user: {
                                id: string;
                                /** Format: email */
                                email: string;
                                /** @enum {string} */
                                role: "ADMIN" | "CHEF" | "COURIER" | "USER";
                                isActive: boolean;
                                createdAt: string;
                                name?: string | null;
                                birthDate?: string | null;
                                /** @enum {string|null} */
                                gender?: "MALE" | "FEMALE" | null;
                                phone?: string | null;
                                profileCompleted?: boolean;
                                hasAddress?: boolean;
                            };
                        };
                    };
                };
                /** @description Input tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Token Google tidak valid atau akun tidak aktif */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akun operasional harus masuk dengan email dan password */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Terlalu banyak percobaan login */
                429: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/refresh": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Rotasi refresh token */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        refreshToken: string;
                    };
                };
            };
            responses: {
                /** @description Token berhasil diperbarui */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            accessToken: string;
                            refreshToken: string;
                            accessTokenExpiresIn: number;
                        };
                    };
                };
                /** @description Input tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Refresh token tidak valid, kedaluwarsa, atau dicabut */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Logout dan cabut refresh token sesi saat ini */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        refreshToken: string;
                    };
                };
            };
            responses: {
                /** @description Berhasil keluar */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            message: string;
                        };
                    };
                };
                /** @description Input tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Profil user saat ini */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Profil user */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            /** Format: email */
                            email: string;
                            /** @enum {string} */
                            role: "ADMIN" | "CHEF" | "COURIER" | "USER";
                            isActive: boolean;
                            createdAt: string;
                            name?: string | null;
                            birthDate?: string | null;
                            /** @enum {string|null} */
                            gender?: "MALE" | "FEMALE" | null;
                            phone?: string | null;
                            profileCompleted?: boolean;
                            hasAddress?: boolean;
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/profile": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Lengkapi atau perbarui data diri pelanggan */
        patch: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        name: string;
                        birthDate: string;
                        /** @enum {string} */
                        gender: "MALE" | "FEMALE";
                        phone: string;
                    };
                };
            };
            responses: {
                /** @description Profil pelanggan berhasil diperbarui */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            /** Format: email */
                            email: string;
                            /** @enum {string} */
                            role: "ADMIN" | "CHEF" | "COURIER" | "USER";
                            isActive: boolean;
                            createdAt: string;
                            name?: string | null;
                            birthDate?: string | null;
                            /** @enum {string|null} */
                            gender?: "MALE" | "FEMALE" | null;
                            phone?: string | null;
                            profileCompleted?: boolean;
                            hasAddress?: boolean;
                        };
                    };
                };
                /** @description Input tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        trace?: never;
    };
    "/api/v1/admin-check": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Cek akses admin (pengujian)
         * @description Endpoint pengujian untuk verifikasi autentikasi dan peran ADMIN.
         */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Akses admin terverifikasi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            ok: boolean;
                            message: string;
                            user: {
                                id: string;
                                email: string;
                                role: string;
                                isActive: boolean;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/packages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Daftar semua paket mingguan (Admin) */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Daftar semua paket mingguan termasuk yang belum dipublikasikan */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            name: string;
                            description: string | null;
                            price: number;
                            imagePath: string | null;
                            isPublished: boolean;
                            weekStart: string;
                            weekEnd: string;
                            deliveryDays: number;
                            createdAt: string;
                            updatedAt: string;
                            packageDays: {
                                id: string;
                                weeklyPackageId: string;
                                dayOfWeek: number;
                                /** @enum {string} */
                                mealSlot: "LUNCH" | "DINNER";
                                price: number;
                                menuName: string;
                                description: string | null;
                                imagePath: string | null;
                                dailyQuota: number | null;
                                createdAt: string;
                                updatedAt: string;
                                packageItems: {
                                    id: string;
                                    packageDayId: string;
                                    menuItemName: string;
                                    itemPrice: number;
                                    createdAt: string;
                                }[];
                            }[];
                        }[];
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        /** Buat paket mingguan baru (Admin) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        name: string;
                        description?: string | null;
                        price: number;
                        isPublished?: boolean;
                        /** Format: date-time */
                        weekStart: string;
                        /** Format: date-time */
                        weekEnd: string;
                        /** @default 6 */
                        deliveryDays?: number;
                        packageDays: {
                            dayOfWeek: number;
                            /**
                             * @default LUNCH
                             * @enum {string}
                             */
                            mealSlot?: "LUNCH" | "DINNER";
                            /** @default 0 */
                            price?: number;
                            menuName: string;
                            description?: string | null;
                            dailyQuota?: number | null;
                            packageItems: {
                                menuItemName: string;
                                /** @default 0 */
                                itemPrice?: number;
                            }[];
                        }[];
                    };
                };
            };
            responses: {
                /** @description Paket mingguan berhasil dibuat */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            name: string;
                            description: string | null;
                            price: number;
                            imagePath: string | null;
                            isPublished: boolean;
                            weekStart: string;
                            weekEnd: string;
                            deliveryDays: number;
                            createdAt: string;
                            updatedAt: string;
                            packageDays: {
                                id: string;
                                weeklyPackageId: string;
                                dayOfWeek: number;
                                /** @enum {string} */
                                mealSlot: "LUNCH" | "DINNER";
                                price: number;
                                menuName: string;
                                description: string | null;
                                imagePath: string | null;
                                dailyQuota: number | null;
                                createdAt: string;
                                updatedAt: string;
                                packageItems: {
                                    id: string;
                                    packageDayId: string;
                                    menuItemName: string;
                                    itemPrice: number;
                                    createdAt: string;
                                }[];
                            }[];
                        };
                    };
                };
                /** @description Input tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/packages/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Detail satu paket mingguan (Admin) */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Detail paket mingguan */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            name: string;
                            description: string | null;
                            price: number;
                            imagePath: string | null;
                            isPublished: boolean;
                            weekStart: string;
                            weekEnd: string;
                            deliveryDays: number;
                            createdAt: string;
                            updatedAt: string;
                            packageDays: {
                                id: string;
                                weeklyPackageId: string;
                                dayOfWeek: number;
                                /** @enum {string} */
                                mealSlot: "LUNCH" | "DINNER";
                                price: number;
                                menuName: string;
                                description: string | null;
                                imagePath: string | null;
                                dailyQuota: number | null;
                                createdAt: string;
                                updatedAt: string;
                                packageItems: {
                                    id: string;
                                    packageDayId: string;
                                    menuItemName: string;
                                    itemPrice: number;
                                    createdAt: string;
                                }[];
                            }[];
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Paket tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        /** Hapus paket mingguan (Admin) */
        delete: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Paket berhasil dihapus */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            message: string;
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Paket tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        options?: never;
        head?: never;
        /** Perbarui paket mingguan (Admin) */
        patch: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        name?: string;
                        description?: string | null;
                        price?: number;
                        isPublished?: boolean;
                        /** Format: date-time */
                        weekStart?: string;
                        /** Format: date-time */
                        weekEnd?: string;
                        /** @default 6 */
                        deliveryDays?: number;
                        packageDays?: {
                            dayOfWeek: number;
                            /**
                             * @default LUNCH
                             * @enum {string}
                             */
                            mealSlot?: "LUNCH" | "DINNER";
                            /** @default 0 */
                            price?: number;
                            menuName: string;
                            description?: string | null;
                            dailyQuota?: number | null;
                            packageItems: {
                                menuItemName: string;
                                /** @default 0 */
                                itemPrice?: number;
                            }[];
                        }[];
                    };
                };
            };
            responses: {
                /** @description Paket mingguan berhasil diperbarui */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            name: string;
                            description: string | null;
                            price: number;
                            imagePath: string | null;
                            isPublished: boolean;
                            weekStart: string;
                            weekEnd: string;
                            deliveryDays: number;
                            createdAt: string;
                            updatedAt: string;
                            packageDays: {
                                id: string;
                                weeklyPackageId: string;
                                dayOfWeek: number;
                                /** @enum {string} */
                                mealSlot: "LUNCH" | "DINNER";
                                price: number;
                                menuName: string;
                                description: string | null;
                                imagePath: string | null;
                                dailyQuota: number | null;
                                createdAt: string;
                                updatedAt: string;
                                packageItems: {
                                    id: string;
                                    packageDayId: string;
                                    menuItemName: string;
                                    itemPrice: number;
                                    createdAt: string;
                                }[];
                            }[];
                        };
                    };
                };
                /** @description Input tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Paket tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        trace?: never;
    };
    "/api/v1/admin/packages/{id}/publish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Publikasikan paket mingguan (Admin) */
        patch: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Paket berhasil dipublikasikan */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            name: string;
                            description: string | null;
                            price: number;
                            imagePath: string | null;
                            isPublished: boolean;
                            weekStart: string;
                            weekEnd: string;
                            deliveryDays: number;
                            createdAt: string;
                            updatedAt: string;
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Paket tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        trace?: never;
    };
    "/api/v1/admin/packages/{id}/unpublish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Batalkan publikasi paket mingguan (Admin) */
        patch: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Publikasi paket berhasil dibatalkan */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            name: string;
                            description: string | null;
                            price: number;
                            imagePath: string | null;
                            isPublished: boolean;
                            weekStart: string;
                            weekEnd: string;
                            deliveryDays: number;
                            createdAt: string;
                            updatedAt: string;
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Paket tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        trace?: never;
    };
    "/api/v1/admin/packages/{id}/days": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Tambah hari/sesi ke paket mingguan (Admin) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        dayOfWeek: number;
                        /**
                         * @default LUNCH
                         * @enum {string}
                         */
                        mealSlot?: "LUNCH" | "DINNER";
                        /** @default 0 */
                        price?: number;
                        menuName: string;
                        description?: string | null;
                        dailyQuota?: number | null;
                        packageItems: {
                            menuItemName: string;
                            /** @default 0 */
                            itemPrice?: number;
                        }[];
                    };
                };
            };
            responses: {
                /** @description PackageDay berhasil dibuat */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            weeklyPackageId: string;
                            dayOfWeek: number;
                            /** @enum {string} */
                            mealSlot: "LUNCH" | "DINNER";
                            price: number;
                            menuName: string;
                            description: string | null;
                            imagePath: string | null;
                            dailyQuota: number | null;
                            createdAt: string;
                            updatedAt: string;
                            packageItems: {
                                id: string;
                                packageDayId: string;
                                menuItemName: string;
                                itemPrice: number;
                                createdAt: string;
                            }[];
                        };
                    };
                };
                /** @description Input tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Paket tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/packages/{id}/days/{dayId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Hapus hari/sesi paket mingguan (Admin) */
        delete: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                    dayId: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description PackageDay berhasil dihapus */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            message: string;
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description PackageDay tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        options?: never;
        head?: never;
        /** Perbarui hari/sesi paket mingguan (Admin) */
        patch: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                    dayId: string;
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        dayOfWeek?: number;
                        /** @enum {string} */
                        mealSlot?: "LUNCH" | "DINNER";
                        price?: number;
                        menuName?: string;
                        description?: string | null;
                        dailyQuota?: number | null;
                        packageItems?: {
                            menuItemName: string;
                            /** @default 0 */
                            itemPrice?: number;
                        }[];
                    };
                };
            };
            responses: {
                /** @description PackageDay berhasil diperbarui */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            weeklyPackageId: string;
                            dayOfWeek: number;
                            /** @enum {string} */
                            mealSlot: "LUNCH" | "DINNER";
                            price: number;
                            menuName: string;
                            description: string | null;
                            imagePath: string | null;
                            dailyQuota: number | null;
                            createdAt: string;
                            updatedAt: string;
                            packageItems: {
                                id: string;
                                packageDayId: string;
                                menuItemName: string;
                                itemPrice: number;
                                createdAt: string;
                            }[];
                        };
                    };
                };
                /** @description Input tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description PackageDay tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        trace?: never;
    };
    "/api/v1/public/menu-today": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Menu hari ini dan jadwal mingguan dari paket terpublikasi (Publik) */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Detail menu sesi siang/malam hari ini dan jadwal Senin-Sabtu */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            packageId: string | null;
                            packageName: string | null;
                            todayDayOfWeek: number;
                            lunch: {
                                menuName: string;
                                description: string | null;
                                imagePath: string | null;
                                pricePerBox: number;
                                items: string[];
                            } | null;
                            dinner: {
                                menuName: string;
                                description: string | null;
                                imagePath: string | null;
                                pricePerBox: number;
                                items: string[];
                            } | null;
                            weeklyDays: {
                                dayOfWeek: number;
                                lunchMenu: string | null;
                                dinnerMenu: string | null;
                            }[];
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/packages": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Daftar paket mingguan terpublikasi (User) */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Daftar paket mingguan yang sudah dipublikasikan */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            name: string;
                            description: string | null;
                            price: number;
                            imagePath: string | null;
                            isPublished: boolean;
                            weekStart: string;
                            weekEnd: string;
                            deliveryDays: number;
                            createdAt: string;
                            updatedAt: string;
                            packageDays: {
                                id: string;
                                weeklyPackageId: string;
                                dayOfWeek: number;
                                /** @enum {string} */
                                mealSlot: "LUNCH" | "DINNER";
                                price: number;
                                menuName: string;
                                description: string | null;
                                imagePath: string | null;
                                dailyQuota: number | null;
                                createdAt: string;
                                updatedAt: string;
                                packageItems: {
                                    id: string;
                                    packageDayId: string;
                                    menuItemName: string;
                                    itemPrice: number;
                                    createdAt: string;
                                }[];
                            }[];
                        }[];
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/packages/{id}/photo": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Unggah foto paket mingguan (Admin) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Foto paket berhasil diunggah */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            name: string;
                            description: string | null;
                            price: number;
                            imagePath: string | null;
                            isPublished: boolean;
                            weekStart: string;
                            weekEnd: string;
                            deliveryDays: number;
                            createdAt: string;
                            updatedAt: string;
                        };
                    };
                };
                /** @description File foto tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Paket tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/packages/{id}/days/{dayId}/photo": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Unggah foto makanan untuk sesi paket (Admin) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                    dayId: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Foto sesi berhasil diunggah */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            weeklyPackageId: string;
                            dayOfWeek: number;
                            /** @enum {string} */
                            mealSlot: "LUNCH" | "DINNER";
                            price: number;
                            menuName: string;
                            description: string | null;
                            imagePath: string | null;
                            dailyQuota: number | null;
                            createdAt: string;
                            updatedAt: string;
                            packageItems: {
                                id: string;
                                packageDayId: string;
                                menuItemName: string;
                                itemPrice: number;
                                createdAt: string;
                            }[];
                        };
                    };
                };
                /** @description File foto tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Sesi paket tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Ambil semua pengaturan sistem (Admin) */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Peta kunci pengaturan sistem beserta nilai default aktif */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            [key: string]: unknown;
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Perbarui satu atau beberapa pengaturan sistem (Admin) */
        patch: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        [key: string]: unknown;
                    };
                };
            };
            responses: {
                /** @description Daftar pengaturan yang berhasil diperbarui */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            key: string;
                            value?: unknown;
                        }[];
                    };
                };
                /** @description Input pengaturan tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        trace?: never;
    };
    "/api/v1/admin/settings/delivery-quote": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Simulasi jarak lurus dari dapur dan ongkir per sesi otomatis (Admin) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        latitude?: number;
                        longitude?: number;
                        address?: string;
                    };
                };
            };
            responses: {
                /** @description Hasil kalkulasi jarak lurus dari lokasi dapur dan ongkir per sesi */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            targetLatitude: number;
                            targetLongitude: number;
                            resolvedFromAddress: boolean;
                            depotLatitude: number;
                            depotLongitude: number;
                            distanceKm: number;
                            billableExtraKm: number;
                            freeRadiusKm: number;
                            feePerKm: number;
                            maxRadiusKm: number | null;
                            inRange: boolean;
                            deliveryFee: number | null;
                        };
                    };
                };
                /** @description Koordinat atau alamat simulasi tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Titik dapur (depot) belum diatur */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/settings/qris": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Lihat gambar QRIS DANA Bisnis aktif (Admin) */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description File gambar QRIS DANA Bisnis */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "image/jpeg": string;
                        "image/png": string;
                        "image/webp": string;
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Gambar QRIS belum diunggah */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        /** Unggah gambar QRIS DANA Bisnis untuk pembayaran manual (Admin) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Gambar QRIS DANA Bisnis berhasil diunggah */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            configured: boolean;
                            /** Format: date-time */
                            uploadedAt: string | null;
                            imageUrl: string | null;
                        };
                    };
                };
                /** @description File gambar QRIS tidak valid atau melebihi 5 MB */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/address": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Ambil alamat default user saat ini */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Alamat default user */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            label: string;
                            street: string;
                            city: string;
                            postalCode: string;
                            note: string | null;
                            latitude: number;
                            longitude: number;
                            isDefault: boolean;
                            createdAt: string;
                            updatedAt: string;
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Alamat belum diatur */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        /** Simpan atau perbarui alamat default user */
        put: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        label: string;
                        street: string;
                        city: string;
                        postalCode: string;
                        note?: string | null;
                        latitude?: number;
                        longitude?: number;
                    };
                };
            };
            responses: {
                /** @description Alamat berhasil disimpan */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            label: string;
                            street: string;
                            city: string;
                            postalCode: string;
                            note: string | null;
                            latitude: number;
                            longitude: number;
                            isDefault: boolean;
                            createdAt: string;
                            updatedAt: string;
                        };
                    };
                };
                /** @description Input tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Riwayat pesanan milik user */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Daftar pesanan milik user */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            userId: string;
                            weeklyPackageId: string | null;
                            /** @enum {string} */
                            status: "DRAFT" | "PENDING_PAYMENT" | "PAID" | "EXPIRED" | "CANCELLED";
                            totalAmount: number;
                            deliveryFee: number;
                            weekStart: string;
                            weekEnd: string;
                            createdAt: string;
                            updatedAt: string;
                            orderDays: {
                                id: string;
                                orderId: string;
                                singleMenuId: string | null;
                                dayOfWeek: number;
                                /** @enum {string} */
                                mealSlot: "LUNCH" | "DINNER";
                                quantity: number;
                                /** @enum {string} */
                                status: "SCHEDULED" | "CANCEL_PENDING" | "CANCELLED" | "IN_PRODUCTION" | "READY" | "OUT_FOR_DELIVERY" | "DELIVERED" | "FAILED";
                                dayPrice: number;
                                deliveryFee: number;
                                note: string | null;
                                createdAt: string;
                                updatedAt: string;
                            }[];
                            payment: {
                                id: string;
                                orderId: string;
                                /** @enum {string} */
                                method: "QRIS" | "VA" | "BANK_TRANSFER";
                                /** @enum {string} */
                                status: "PENDING" | "AWAITING_VERIFICATION" | "PAID" | "EXPIRED" | "FAILED" | "PARTIALLY_REFUNDED" | "REFUNDED";
                                amount: number;
                                uniqueCode: number | null;
                                payableAmount: number;
                                providerRef: string | null;
                                expiredAt: string | null;
                                paidAt: string | null;
                                metadata?: unknown;
                                hasProof: boolean;
                                proofImageUrl: string | null;
                                rejectionReason: string | null;
                                latestProof: {
                                    id: string;
                                    /** Format: date-time */
                                    uploadedAt: string;
                                    /** @enum {string} */
                                    reviewStatus: "PENDING_REVIEW" | "APPROVED" | "REJECTED";
                                    rejectionReason: string | null;
                                    reviewedById: string | null;
                                    /** Format: date-time */
                                    reviewedAt: string | null;
                                } | null;
                                createdAt: string;
                                updatedAt: string;
                            } | null;
                        }[];
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        /** Buat pesanan mingguan baru (User) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        weeklyPackageId: string;
                        days: {
                            dayOfWeek: number;
                            /** @enum {string} */
                            mealSlot: "LUNCH" | "DINNER";
                            /** @default 1 */
                            quantity?: number;
                        }[];
                    } | {
                        singleMenuId: string;
                        orderDate: string;
                        /** @enum {string} */
                        mealSlot: "LUNCH" | "DINNER";
                        /** @default 1 */
                        quantity?: number;
                        note?: string | null;
                    };
                };
            };
            responses: {
                /** @description Pesanan berhasil dibuat */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            /** @enum {string} */
                            status: "DRAFT" | "PENDING_PAYMENT" | "PAID" | "EXPIRED" | "CANCELLED";
                            totalAmount: number;
                            deliveryFee: number;
                            weekStart: string;
                            weekEnd: string;
                            createdAt: string;
                            updatedAt: string;
                            orderDays: {
                                id: string;
                                dayOfWeek: number;
                                /** @enum {string} */
                                mealSlot: "LUNCH" | "DINNER";
                                /** @enum {string} */
                                status: "SCHEDULED" | "CANCEL_PENDING" | "CANCELLED" | "IN_PRODUCTION" | "READY" | "OUT_FOR_DELIVERY" | "DELIVERED" | "FAILED";
                                quantity: number;
                                dayPrice: number;
                                deliveryFee: number;
                                note: string | null;
                            }[];
                        };
                    };
                };
                /** @description Input tidak valid atau hari/sesi tidak tersedia */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak atau paket belum dipublikasikan */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Paket mingguan tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Alamat tidak memenuhi syarat, di luar jangkauan, atau cut-off lewat */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Kesalahan konfigurasi server */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Detail satu pesanan milik user */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Detail pesanan */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            userId: string;
                            weeklyPackageId: string | null;
                            /** @enum {string} */
                            status: "DRAFT" | "PENDING_PAYMENT" | "PAID" | "EXPIRED" | "CANCELLED";
                            totalAmount: number;
                            deliveryFee: number;
                            weekStart: string;
                            weekEnd: string;
                            createdAt: string;
                            updatedAt: string;
                            orderDays: {
                                id: string;
                                orderId: string;
                                singleMenuId: string | null;
                                dayOfWeek: number;
                                /** @enum {string} */
                                mealSlot: "LUNCH" | "DINNER";
                                quantity: number;
                                /** @enum {string} */
                                status: "SCHEDULED" | "CANCEL_PENDING" | "CANCELLED" | "IN_PRODUCTION" | "READY" | "OUT_FOR_DELIVERY" | "DELIVERED" | "FAILED";
                                dayPrice: number;
                                deliveryFee: number;
                                note: string | null;
                                createdAt: string;
                                updatedAt: string;
                            }[];
                            payment: {
                                id: string;
                                orderId: string;
                                /** @enum {string} */
                                method: "QRIS" | "VA" | "BANK_TRANSFER";
                                /** @enum {string} */
                                status: "PENDING" | "AWAITING_VERIFICATION" | "PAID" | "EXPIRED" | "FAILED" | "PARTIALLY_REFUNDED" | "REFUNDED";
                                amount: number;
                                uniqueCode: number | null;
                                payableAmount: number;
                                providerRef: string | null;
                                expiredAt: string | null;
                                paidAt: string | null;
                                metadata?: unknown;
                                hasProof: boolean;
                                proofImageUrl: string | null;
                                rejectionReason: string | null;
                                latestProof: {
                                    id: string;
                                    /** Format: date-time */
                                    uploadedAt: string;
                                    /** @enum {string} */
                                    reviewStatus: "PENDING_REVIEW" | "APPROVED" | "REJECTED";
                                    rejectionReason: string | null;
                                    reviewedById: string | null;
                                    /** Format: date-time */
                                    reviewedAt: string | null;
                                } | null;
                                createdAt: string;
                                updatedAt: string;
                            } | null;
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Pesanan tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders/{id}/days/{dayId}/note": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** Simpan atau perbarui catatan per hari/sesi pesanan */
        put: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                    dayId: string;
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        note?: string | null;
                    };
                };
            };
            responses: {
                /** @description Catatan berhasil disimpan */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            note: string | null;
                        };
                    };
                };
                /** @description Input tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Pesanan atau hari pesanan tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders/{id}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Batalkan pesanan yang belum dibayar milik user */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Pesanan berhasil dibatalkan */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            userId: string;
                            weeklyPackageId: string | null;
                            /** @enum {string} */
                            status: "DRAFT" | "PENDING_PAYMENT" | "PAID" | "EXPIRED" | "CANCELLED";
                            totalAmount: number;
                            deliveryFee: number;
                            weekStart: string;
                            weekEnd: string;
                            createdAt: string;
                            updatedAt: string;
                            orderDays: {
                                id: string;
                                orderId: string;
                                singleMenuId: string | null;
                                dayOfWeek: number;
                                /** @enum {string} */
                                mealSlot: "LUNCH" | "DINNER";
                                quantity: number;
                                /** @enum {string} */
                                status: "SCHEDULED" | "CANCEL_PENDING" | "CANCELLED" | "IN_PRODUCTION" | "READY" | "OUT_FOR_DELIVERY" | "DELIVERED" | "FAILED";
                                dayPrice: number;
                                deliveryFee: number;
                                note: string | null;
                                createdAt: string;
                                updatedAt: string;
                            }[];
                            payment: {
                                id: string;
                                orderId: string;
                                /** @enum {string} */
                                method: "QRIS" | "VA" | "BANK_TRANSFER";
                                /** @enum {string} */
                                status: "PENDING" | "AWAITING_VERIFICATION" | "PAID" | "EXPIRED" | "FAILED" | "PARTIALLY_REFUNDED" | "REFUNDED";
                                amount: number;
                                uniqueCode: number | null;
                                payableAmount: number;
                                providerRef: string | null;
                                expiredAt: string | null;
                                paidAt: string | null;
                                metadata?: unknown;
                                hasProof: boolean;
                                proofImageUrl: string | null;
                                rejectionReason: string | null;
                                latestProof: {
                                    id: string;
                                    /** Format: date-time */
                                    uploadedAt: string;
                                    /** @enum {string} */
                                    reviewStatus: "PENDING_REVIEW" | "APPROVED" | "REJECTED";
                                    rejectionReason: string | null;
                                    reviewedById: string | null;
                                    /** Format: date-time */
                                    reviewedAt: string | null;
                                } | null;
                                createdAt: string;
                                updatedAt: string;
                            } | null;
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Pesanan tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Pesanan tidak dapat dibatalkan */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders/{id}/pay": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Buat instruksi pembayaran untuk pesanan (QRIS / Transfer Bank / VA) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        /** @enum {string} */
                        method: "QRIS" | "VA" | "BANK_TRANSFER";
                        bank?: string | null;
                    };
                };
            };
            responses: {
                /** @description Instruksi pembayaran berhasil dibuat */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            paymentId: string;
                            /** @enum {string} */
                            method: "QRIS" | "VA" | "BANK_TRANSFER";
                            /** @enum {string} */
                            status: "PENDING" | "AWAITING_VERIFICATION" | "PAID" | "EXPIRED" | "FAILED" | "PARTIALLY_REFUNDED" | "REFUNDED";
                            amount: number;
                            uniqueCode: number | null;
                            payableAmount: number;
                            providerRef: string;
                            qrString: string | null;
                            vaNumber: string | null;
                            qrisImageUrl: string | null;
                            bankTransfer: {
                                bankName: string;
                                accountNumber: string;
                                accountHolderName: string;
                            } | null;
                            /** Format: date-time */
                            expiredAt: string;
                        };
                    };
                };
                /** @description Input tidak valid atau metode pembayaran tidak sesuai mode */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Pesanan tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Status pesanan tidak menunggu pembayaran, pembayaran sudah ada, atau tujuan bayar belum dikonfigurasi */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Terjadi kesalahan pada server */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders/{id}/payment": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Ambil instruksi pembayaran, kode unik, tujuan bayar, dan status bukti pesanan */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Instruksi dan status pembayaran pesanan */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            paymentId: string;
                            orderId: string;
                            /** @enum {string} */
                            method: "QRIS" | "VA" | "BANK_TRANSFER";
                            /** @enum {string} */
                            status: "PENDING" | "AWAITING_VERIFICATION" | "PAID" | "EXPIRED" | "FAILED" | "PARTIALLY_REFUNDED" | "REFUNDED";
                            amount: number;
                            uniqueCode: number | null;
                            payableAmount: number;
                            providerRef: string | null;
                            qrString: string | null;
                            vaNumber: string | null;
                            qrisImageUrl: string | null;
                            bankTransfer: {
                                bankName: string;
                                accountNumber: string;
                                accountHolderName: string;
                            } | null;
                            /** Format: date-time */
                            expiredAt: string | null;
                            /** Format: date-time */
                            paidAt: string | null;
                            hasProof: boolean;
                            proofImageUrl: string | null;
                            rejectionReason: string | null;
                            latestProof: {
                                id: string;
                                /** Format: date-time */
                                uploadedAt: string;
                                /** @enum {string} */
                                reviewStatus: "PENDING_REVIEW" | "APPROVED" | "REJECTED";
                                rejectionReason: string | null;
                                reviewedById: string | null;
                                /** Format: date-time */
                                reviewedAt: string | null;
                            } | null;
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Pesanan atau pembayaran tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders/{id}/payment/qris": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Unduh gambar QRIS DANA Bisnis untuk pesanan yang sedang menunggu pembayaran */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description File gambar QRIS DANA Bisnis */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "image/jpeg": string;
                        "image/png": string;
                        "image/webp": string;
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Pesanan atau gambar QRIS tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Pesanan tidak lagi menunggu pembayaran */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders/{id}/payment/proof": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Lihat gambar bukti pembayaran pesanan (hanya Admin dan pemilik pesanan) */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description File gambar bukti pembayaran */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "image/jpeg": string;
                        "image/png": string;
                        "image/webp": string;
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Pesanan atau bukti pembayaran tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        /** Unggah bukti pembayaran (JPEG/PNG/WebP, maks 5 MB) untuk pesanan milik user */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Bukti pembayaran berhasil diunggah dan menunggu verifikasi admin */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            paymentId: string;
                            orderId: string;
                            /** @enum {string} */
                            status: "PENDING" | "AWAITING_VERIFICATION" | "PAID" | "EXPIRED" | "FAILED" | "PARTIALLY_REFUNDED" | "REFUNDED";
                            proofId: string;
                            /** Format: date-time */
                            uploadedAt: string;
                            /** @enum {string} */
                            reviewStatus: "PENDING_REVIEW" | "APPROVED" | "REJECTED";
                        };
                    };
                };
                /** @description File bukti tidak ada, format tidak didukung, atau melebihi 5 MB */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Pesanan tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Pesanan/pembayaran tidak menerima unggahan bukti baru atau sudah kedaluwarsa */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Terlalu banyak percobaan unggah bukti */
                429: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Terjadi kesalahan pada server */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/orders/{id}/payment/confirm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Konfirmasi pembayaran manual menunggu verifikasi dan terbitkan nota PDF (Admin) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Pembayaran berhasil dikonfirmasi lunas dan nota diterbitkan */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            orderId: string;
                            paymentId: string;
                            /** @enum {string} */
                            orderStatus: "PAID";
                            /** @enum {string} */
                            paymentStatus: "PAID";
                            invoiceNo: string;
                            /** Format: date-time */
                            paidAt: string;
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Pesanan tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Pesanan sudah dibatalkan/kedaluwarsa atau pembayaran tidak menunggu verifikasi */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Terjadi kesalahan pada server */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/orders/{id}/payment/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Tolak bukti pembayaran manual dengan alasan wajib dan perpanjang waktu 2 jam (Admin) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        reason: string;
                    };
                };
            };
            responses: {
                /** @description Bukti pembayaran ditolak dan waktu unggah ulang diperpanjang 2 jam */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            orderId: string;
                            paymentId: string;
                            /** @enum {string} */
                            paymentStatus: "PENDING";
                            rejectionReason: string;
                            /** Format: date-time */
                            expiredAt: string;
                        };
                    };
                };
                /** @description Alasan penolakan tidak valid atau kosong */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Pesanan tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Pesanan tidak aktif atau pembayaran tidak menunggu verifikasi */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Terjadi kesalahan pada server */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders/{id}/invoice": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Ambil metadata nota pesanan (User pemilik / Admin) */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Metadata nota pesanan */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            orderId: string;
                            invoiceNo: string;
                            amount: number;
                            signedUrl: string;
                            /** Format: date-time */
                            issuedAt: string;
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Pesanan atau nota tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/invoices/{id}/download": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Unduh PDF nota lewat signed URL */
        get: {
            parameters: {
                query: {
                    token: string;
                    exp: string;
                };
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description File PDF nota pembayaran */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/pdf": string;
                    };
                };
                /** @description Token atau tanda tangan tidak valid atau kedaluwarsa */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Nota atau file nota tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/orders/{id}/days/{dayId}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Ajukan pembatalan dan refund untuk satu hari/sesi pesanan (User) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                    dayId: string;
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        reason?: string | null;
                    };
                };
            };
            responses: {
                /** @description Pengajuan pembatalan berhasil dibuat */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            /** @enum {string} */
                            status: "REQUESTED" | "APPROVED" | "REJECTED" | "PROCESSING" | "REFUNDED" | "FAILED";
                            amount: number;
                            rfdNo: string | null;
                            gatewayRef: string | null;
                            /** Format: date-time */
                            processedAt: string | null;
                            /** Format: date-time */
                            createdAt: string;
                        };
                    };
                };
                /** @description Input tidak valid atau nominal refund tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Pesanan atau hari pesanan tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Pesanan belum lunas, batas waktu lewat, tidak memenuhi syarat, atau sudah diajukan */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Terjadi kesalahan pada server */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/refunds": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Daftar semua pengajuan pembatalan dan refund (Admin) */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Daftar semua refund */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            /** @enum {string} */
                            status: "REQUESTED" | "APPROVED" | "REJECTED" | "PROCESSING" | "REFUNDED" | "FAILED";
                            amount: number;
                            reason: string | null;
                            rfdNo: string | null;
                            gatewayRef: string | null;
                            /** Format: date-time */
                            processedAt: string | null;
                            /** Format: date-time */
                            createdAt: string;
                            orderDay: {
                                id: string;
                                dayOfWeek: number;
                                /** @enum {string} */
                                mealSlot: "LUNCH" | "DINNER";
                                quantity: number;
                                /** @enum {string} */
                                status: "SCHEDULED" | "CANCEL_PENDING" | "CANCELLED" | "IN_PRODUCTION" | "READY" | "OUT_FOR_DELIVERY" | "DELIVERED" | "FAILED";
                                order: {
                                    id: string;
                                    userId: string;
                                    /** @enum {string} */
                                    status: "DRAFT" | "PENDING_PAYMENT" | "PAID" | "EXPIRED" | "CANCELLED";
                                    /** Format: date-time */
                                    weekStart: string;
                                };
                            };
                            user: {
                                id: string;
                                email: string;
                                /** @enum {string} */
                                role: "ADMIN" | "CHEF" | "COURIER" | "USER";
                            };
                            admin: {
                                id: string;
                                email: string;
                                /** @enum {string} */
                                role: "ADMIN" | "CHEF" | "COURIER" | "USER";
                            } | null;
                        }[];
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Setujui, tolak, atau proses pengembalian dana manual (Admin) */
        patch: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        refundId: string;
                        /** @enum {string} */
                        action: "APPROVE" | "REJECT" | "PROCESS";
                        adminNote?: string | null;
                        referenceNumber?: string | null;
                        rejectionReason?: string | null;
                    };
                };
            };
            responses: {
                /** @description Status refund berhasil diperbarui */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            /** @enum {string} */
                            status: "REQUESTED" | "APPROVED" | "REJECTED" | "PROCESSING" | "REFUNDED" | "FAILED";
                            /** @enum {string} */
                            action: "APPROVE" | "REJECT" | "PROCESS";
                            rfdNo?: string | null;
                            /** @enum {string} */
                            paymentStatus?: "PENDING" | "PAID" | "EXPIRED" | "FAILED" | "PARTIALLY_REFUNDED" | "REFUNDED";
                        };
                    };
                };
                /** @description Input tidak valid, alasan tolak kosong, atau nomor referensi kosong */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Refund tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Status refund tidak sesuai atau total refund melebihi dana dibayar */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Terjadi kesalahan pada server */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        trace?: never;
    };
    "/api/v1/chef/recap": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Rekap harian chef per sesi (LUNCH/DINNER), hanya order PAID */
        get: {
            parameters: {
                query: {
                    date: string;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Rekap porsi menu, daftar sesi pelanggan, dan catatan untuk tanggal yang diminta */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            date: string;
                            dayOfWeek: number;
                            items: {
                                menuItemName: string;
                                jumlah: number;
                            }[];
                            boxes: number;
                            sessions: {
                                orderDayId: string;
                                dayOfWeek: number;
                                /** @enum {string} */
                                mealSlot: "LUNCH" | "DINNER";
                                /** @enum {string} */
                                status: "SCHEDULED" | "CANCEL_PENDING" | "CANCELLED" | "IN_PRODUCTION" | "READY" | "OUT_FOR_DELIVERY" | "DELIVERED" | "FAILED";
                                customerName: string;
                                packageName: string;
                                quantity: number;
                                items: string[];
                                note: string | null;
                            }[];
                            notes: {
                                orderDayId: string;
                                dayOfWeek: number;
                                /** @enum {string} */
                                mealSlot: "LUNCH" | "DINNER";
                                note: string | null;
                            }[];
                            totalOrderDays: number;
                        };
                    };
                };
                /** @description Parameter tanggal tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/chef/days/{id}/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Mulai produksi hari pesanan (SCHEDULED -> IN_PRODUCTION) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Status hari pesanan berubah menjadi IN_PRODUCTION */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            dayOfWeek: number;
                            /** @enum {string} */
                            status: "IN_PRODUCTION";
                        };
                    };
                };
                /** @description Parameter tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Hari pesanan tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Status hari pesanan tidak valid untuk dimulai */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/chef/days/{id}/ready": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Tandai pesanan selesai dimasak (SCHEDULED atau IN_PRODUCTION -> READY) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Status hari pesanan berubah menjadi READY dan siap dikirim kurir */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            dayOfWeek: number;
                            /** @enum {string} */
                            status: "READY";
                        };
                    };
                };
                /** @description Parameter tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Hari pesanan tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Status hari pesanan tidak valid untuk ditandai selesai */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/assignments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Daftar penugasan kurir dan sesi pesanan pada tanggal tertentu (Admin) */
        get: {
            parameters: {
                query: {
                    date: string;
                    slot?: "LUNCH" | "DINNER";
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Daftar penugasan kurir per sesi pada tanggal terpilih */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            date: string;
                            totalAssigned: number;
                            totalUnassigned: number;
                            totalUnassignable: number;
                            totalBoxes: number;
                            assignments: {
                                id: string;
                                orderId: string;
                                orderDayId: string;
                                courierId: string;
                                courierEmail: string | null;
                                dayOfWeek: number;
                                /** @enum {string} */
                                mealSlot: "LUNCH" | "DINNER";
                                quantity: number;
                                status: string;
                                isManual: boolean;
                                unassignable: boolean;
                                reason: string | null;
                                assigned: boolean;
                                customerEmail: string;
                                addressLabel: string | null;
                                city: string | null;
                                distanceKm: number | null;
                            }[];
                        };
                    };
                };
                /** @description Parameter tanggal atau sesi tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/assignments/generate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Kelompokkan dan tugaskan kurir otomatis per tanggal/sesi (Admin) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        date: string;
                        /** @enum {string|null} */
                        slot?: "LUNCH" | "DINNER" | null;
                    };
                };
            };
            responses: {
                /** @description Hasil penugasan kurir otomatis */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            date: string;
                            totalAssignable: number;
                            totalUnassignable: number;
                            totalBoxes: number;
                            assignments: {
                                id: string;
                                orderId: string;
                                orderDayId: string;
                                courierId: string;
                                courierEmail: string | null;
                                dayOfWeek: number;
                                /** @enum {string} */
                                mealSlot: "LUNCH" | "DINNER";
                                quantity: number;
                                status: string;
                                isManual: boolean;
                                unassignable: boolean;
                                reason: string | null;
                            }[];
                        };
                    };
                };
                /** @description Input tidak valid, depot belum diatur, atau belum ada kurir aktif */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/assignments/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Pindahkan kurir penugasan secara manual (Admin) */
        patch: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        courierId?: string | null;
                        stopOrder?: number | null;
                    };
                };
            };
            responses: {
                /** @description Penugasan berhasil diperbarui secara manual */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            courierId: string;
                            courierEmail: string | null;
                            stopOrder: number | null;
                            isManual: boolean;
                        };
                    };
                };
                /** @description Kurir tidak aktif/bukan COURIER atau kapasitas kurir terlampaui */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Penugasan tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        trace?: never;
    };
    "/api/v1/admin/assignments/reports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Laporan pengiriman kurir (terkirim dan tidak terkirim) per tanggal (Admin) */
        get: {
            parameters: {
                query: {
                    date: string;
                    slot?: "LUNCH" | "DINNER";
                    courierId?: string;
                    status?: "DELIVERED" | "FAILED";
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Ringkasan trip dan daftar kiriman selesai/gagal pada tanggal terpilih */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            date: string;
                            summary: {
                                totalDelivered: number;
                                totalFailed: number;
                                totalBoxesDelivered: number;
                                totalBoxesFailed: number;
                                totalCompletedTrips: number;
                            };
                            trips: {
                                id: string;
                                courierId: string;
                                courierEmail: string;
                                courierName: string | null;
                                /** @enum {string} */
                                mealSlot: "LUNCH" | "DINNER";
                                /** @enum {string} */
                                status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
                                selectedRoute: string | null;
                                startedAt: string | null;
                                completedAt: string | null;
                                totalStops: number;
                                deliveredStops: number;
                                failedStops: number;
                            }[];
                            items: {
                                orderDayId: string;
                                orderId: string;
                                stopId: string | null;
                                tripId: string | null;
                                /** @enum {string|null} */
                                tripStatus: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED" | null;
                                tripCompletedAt: string | null;
                                courierId: string | null;
                                courierEmail: string | null;
                                courierName: string | null;
                                customerEmail: string;
                                customerName: string | null;
                                addressLabel: string | null;
                                city: string | null;
                                dayOfWeek: number;
                                /** @enum {string} */
                                mealSlot: "LUNCH" | "DINNER";
                                quantity: number;
                                /** @enum {string} */
                                status: "DELIVERED" | "FAILED";
                                stopOrder: number | null;
                                deliveredAt: string | null;
                                failedReason: string | null;
                                hasProofPhoto: boolean;
                            }[];
                        };
                    };
                };
                /** @description Parameter laporan tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/assignments/reports/stops/{id}/proof": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Unduh foto bukti pengantaran stop untuk laporan admin */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description File gambar bukti pengantaran */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "image/jpeg": string;
                        "image/png": string;
                        "image/webp": string;
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Foto bukti tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/courier/deliveries": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Daftar pengantaran hari ini milik kurir, dikelompokkan per sesi */
        get: {
            parameters: {
                query?: {
                    date?: string;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Daftar pengantaran kurir per sesi (LUNCH dan DINNER) */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            date: string;
                            sessions: {
                                /** @enum {string} */
                                slot: "LUNCH" | "DINNER";
                                window: {
                                    courierStart: string;
                                    courierEnd: string;
                                };
                                canStartTrip: boolean;
                                trip: {
                                    id: string;
                                    /** @enum {string} */
                                    status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
                                    selectedRoute: string | null;
                                } | null;
                                totalStops: number;
                                totalBoxes: number;
                                readyCount: number;
                                items: {
                                    orderDayId: string;
                                    orderId: string;
                                    status: string;
                                    quantity: number;
                                    customerName: string | null;
                                    customerPhone: string | null;
                                    address: {
                                        label: string;
                                        street: string;
                                        city: string;
                                        postalCode: string;
                                        note: string | null;
                                        latitude: number;
                                        longitude: number;
                                    } | null;
                                    orderNote: string | null;
                                    stopId: string | null;
                                    /** @enum {string|null} */
                                    stopStatus: "PENDING" | "DELIVERED" | "FAILED" | null;
                                    stopOrder: number | null;
                                    failedReason: string | null;
                                    hasProofPhoto: boolean;
                                }[];
                            }[];
                        };
                    };
                };
                /** @description Parameter tanggal tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/courier/trips": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Mulai Trip per (kurir, tanggal, sesi) di jendela antar sesi */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        date: string;
                        /** @enum {string} */
                        slot: "LUNCH" | "DINNER";
                    };
                };
            };
            responses: {
                /** @description Trip berhasil dibuat beserta 4 opsi rute A-D */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            trip: {
                                id: string;
                                /** @enum {string} */
                                status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
                                date: string;
                                /** @enum {string} */
                                mealSlot: "LUNCH" | "DINNER";
                            };
                            stops: {
                                id: string;
                                orderDayId: string;
                                stopOrder: number;
                                /** @enum {string} */
                                mealSlot: "LUNCH" | "DINNER";
                                quantity: number;
                                /** @enum {string} */
                                status: "PENDING" | "DELIVERED" | "FAILED";
                                latitude: number | null;
                                longitude: number | null;
                            }[];
                            routes: {
                                option: string;
                                totalDistanceMeters: number;
                                totalDurationSeconds: number;
                                stopIds: string[];
                                estimated: boolean;
                                polyline: string | null;
                            }[];
                            skipped: {
                                orderDayId: string;
                                reason: string;
                            }[];
                        };
                    };
                };
                /** @description Input tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Di luar jendela sesi, trip sudah ada, atau tidak ada pesanan READY */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Konfigurasi depot belum diatur */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/courier/trips/{id}/routes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Ambil opsi rute A-D yang tersimpan untuk trip kurir */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Daftar opsi rute A-D milik trip */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            trip: {
                                id: string;
                                /** @enum {string} */
                                status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
                                selectedRoute: string | null;
                            };
                            routes: {
                                option: string;
                                totalDistanceMeters: number;
                                totalDurationSeconds: number;
                                stopIds: string[];
                                estimated: boolean;
                                polyline: string | null;
                            }[];
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Trip tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/courier/trips/{id}/select-route": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Pilih opsi rute A-D dan mulai perjalanan (IN_PROGRESS) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        /** @enum {string} */
                        option: "A" | "B" | "C" | "D";
                    };
                };
            };
            responses: {
                /** @description Rute terpilih, trip dimulai */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            trip: {
                                id: string;
                                /** @enum {string} */
                                status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
                                /** @enum {string} */
                                selectedRoute: "A" | "B" | "C" | "D";
                            };
                        };
                    };
                };
                /** @description Input tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Trip atau opsi rute tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Trip sudah dimulai atau status pengantaran berubah */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Data urutan rute tidak valid */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/courier/stops/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Ubah status stop menjadi DELIVERED (wajib foto) atau FAILED (wajib alasan) */
        patch: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Status stop berhasil diperbarui */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            orderDayId: string;
                            /** @enum {string} */
                            status: "DELIVERED" | "FAILED";
                            /** Format: date-time */
                            deliveredAt: string | null;
                        };
                    };
                };
                /** @description Input atau file foto bukti tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Stop tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Trip tidak berjalan atau stop sudah final */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        trace?: never;
    };
    "/api/v1/courier/trips/{id}/complete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Selesaikan trip setelah seluruh stop berstatus final */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Trip selesai */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            trip: {
                                id: string;
                                /** @enum {string} */
                                status: "COMPLETED";
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Trip tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Masih ada stop PENDING atau trip tidak sedang berjalan */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/courier/stops/{id}/proof": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Unduh foto bukti pengantaran stop (hanya kurir pemilik trip) */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description File gambar bukti pengantaran */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "image/jpeg": string;
                        "image/png": string;
                        "image/webp": string;
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Foto bukti tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/overview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Ringkasan dashboard dan laporan operasional harian/mingguan (Admin) */
        get: {
            parameters: {
                query?: {
                    date?: string;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Ringkasan metrik pesanan, pendapatan, ongkir, refund, dan kesiapan dapur */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            date: string;
                            ordersByStatus: {
                                total: number;
                                paid: number;
                                pendingPayment: number;
                                expired: number;
                                cancelled: number;
                                draft: number;
                            };
                            financials: {
                                grossPaidRevenue: number;
                                totalDeliveryFeePaid: number;
                                totalRefundedAmount: number;
                                netRevenue: number;
                            };
                            todayBoxes: {
                                lunchStops: number;
                                lunchBoxes: number;
                                dinnerStops: number;
                                dinnerBoxes: number;
                                totalStops: number;
                                totalBoxes: number;
                            };
                            pendingRefundRequests: number;
                            approvedRefundsAwaitingProcess: number;
                            publishedPackagesCount: number;
                            activeCouriersCount: number;
                            readiness: {
                                depotConfigured: boolean;
                                depotName: string | null;
                                depotAddress: string | null;
                                depotInSurakarta: boolean;
                                freeDeliveryRadiusKm: number;
                                deliveryFeePerKm: number;
                                maxDeliveryRadiusKm: number | null;
                                deliveryFeeNeedsAttention: boolean;
                            };
                        };
                    };
                };
                /** @description Parameter tanggal tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/orders": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Daftar semua pesanan pelanggan beserta jarak dari dapur dan status bayar (Admin) */
        get: {
            parameters: {
                query?: {
                    status?: "DRAFT" | "PENDING_PAYMENT" | "PAID" | "EXPIRED" | "CANCELLED";
                    statusGroup?: "NEW" | "APPROVED" | "CANCELLED";
                    paymentStatus?: "PENDING" | "AWAITING_VERIFICATION" | "PAID" | "EXPIRED" | "FAILED" | "PARTIALLY_REFUNDED" | "REFUNDED";
                    weekStart?: string;
                    courierId?: string;
                    search?: string;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Daftar pesanan seluruh pelanggan sesuai filter */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            userId: string;
                            customerEmail: string;
                            weeklyPackageId: string | null;
                            packageName: string;
                            /** @enum {string} */
                            status: "DRAFT" | "PENDING_PAYMENT" | "PAID" | "EXPIRED" | "CANCELLED";
                            totalAmount: number;
                            deliveryFee: number;
                            weekStart: string;
                            weekEnd: string;
                            createdAt: string;
                            updatedAt: string;
                            customerAddress: {
                                label: string;
                                street: string;
                                city: string;
                                postalCode: string;
                                note: string | null;
                                latitude: number;
                                longitude: number;
                                distanceKm: number | null;
                            } | null;
                            payment: {
                                id: string;
                                /** @enum {string} */
                                method: "QRIS" | "VA" | "BANK_TRANSFER";
                                /** @enum {string} */
                                status: "PENDING" | "AWAITING_VERIFICATION" | "PAID" | "EXPIRED" | "FAILED" | "PARTIALLY_REFUNDED" | "REFUNDED";
                                amount: number;
                                uniqueCode: number | null;
                                payableAmount: number;
                                providerRef: string | null;
                                paidAt: string | null;
                                expiredAt: string | null;
                                hasProof: boolean;
                                proofImageUrl: string | null;
                                latestProof: {
                                    id: string;
                                    /** Format: date-time */
                                    uploadedAt: string;
                                    /** @enum {string} */
                                    reviewStatus: "PENDING_REVIEW" | "APPROVED" | "REJECTED";
                                    rejectionReason: string | null;
                                    reviewedById: string | null;
                                    /** Format: date-time */
                                    reviewedAt: string | null;
                                } | null;
                            } | null;
                            invoice: {
                                id: string;
                                invoiceNo: string;
                                amount: number;
                                issuedAt: string;
                            } | null;
                            orderDays: {
                                id: string;
                                dayOfWeek: number;
                                date: string;
                                /** @enum {string} */
                                mealSlot: "LUNCH" | "DINNER";
                                quantity: number;
                                /** @enum {string} */
                                status: "SCHEDULED" | "CANCEL_PENDING" | "CANCELLED" | "IN_PRODUCTION" | "READY" | "OUT_FOR_DELIVERY" | "DELIVERED" | "FAILED";
                                dayPrice: number;
                                deliveryFee: number;
                                note: string | null;
                                courierId: string | null;
                                courierEmail: string | null;
                            }[];
                        }[];
                    };
                };
                /** @description Parameter filter tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/orders/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Hapus permanen pesanan yang sudah dibatalkan atau kedaluwarsa (Admin) */
        delete: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Pesanan berhasil dihapus */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            /** @enum {boolean} */
                            deleted: true;
                            id: string;
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Pesanan tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Hanya pesanan dibatalkan atau kedaluwarsa yang dapat dihapus */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Terjadi kesalahan pada server */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/users": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Daftar semua akun pengguna lintas peran (Admin) */
        get: {
            parameters: {
                query?: {
                    role?: "ADMIN" | "CHEF" | "COURIER" | "USER";
                    isActive?: "true" | "false";
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Daftar akun pengguna tanpa field rahasia */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            /** Format: email */
                            email: string;
                            /** @enum {string} */
                            role: "ADMIN" | "CHEF" | "COURIER" | "USER";
                            isActive: boolean;
                            createdAt: string;
                            updatedAt: string;
                        }[];
                    };
                };
                /** @description Parameter filter tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        /** Buat akun pengguna baru untuk peran apa pun (Admin) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        /** Format: email */
                        email: string;
                        password: string;
                        /** @enum {string} */
                        role: "ADMIN" | "CHEF" | "COURIER" | "USER";
                    };
                };
            };
            responses: {
                /** @description Akun pengguna berhasil dibuat */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            /** Format: email */
                            email: string;
                            /** @enum {string} */
                            role: "ADMIN" | "CHEF" | "COURIER" | "USER";
                            isActive: boolean;
                            createdAt: string;
                            updatedAt: string;
                        };
                    };
                };
                /** @description Input akun tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Email sudah terdaftar */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Terjadi kesalahan pada server */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/users/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Aktif/nonaktifkan akun, ubah peran, atau reset password pengguna (Admin) */
        patch: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        /** @enum {string} */
                        role?: "ADMIN" | "CHEF" | "COURIER" | "USER";
                        isActive?: boolean;
                        newPassword?: string;
                    };
                };
            };
            responses: {
                /** @description Akun pengguna berhasil diperbarui */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            /** Format: email */
                            email: string;
                            /** @enum {string} */
                            role: "ADMIN" | "CHEF" | "COURIER" | "USER";
                            isActive: boolean;
                            createdAt: string;
                            updatedAt: string;
                        };
                    };
                };
                /** @description Input perubahan akun tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akun pengguna tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Admin tidak boleh menonaktifkan atau menurunkan peran diri sendiri */
                409: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Terjadi kesalahan pada server */
                500: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        trace?: never;
    };
    "/api/v1/admin/audit-logs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Daftar riwayat audit log aksi admin (Admin) */
        get: {
            parameters: {
                query?: {
                    entityType?: string;
                    limit?: number;
                };
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Daftar riwayat audit log terbaru */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            action: string;
                            entityType: string;
                            entityId: string;
                            userId: string | null;
                            actorEmail: string | null;
                            oldValues?: unknown;
                            newValues?: unknown;
                            createdAt: string;
                        }[];
                    };
                };
                /** @description Parameter filter audit log tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/menu-photos/{filename}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Ambil file foto menu makanan */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    filename: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description File gambar menu */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
                /** @description Foto tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/public/menus": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Daftar menu makanan sekali pesan yang dipublikasikan (Publik) */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Daftar menu sekali pesan tersedia */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            name: string;
                            description: string | null;
                            price: number;
                            imagePath: string | null;
                            isPublished: boolean;
                            createdAt: string;
                            updatedAt: string;
                        }[];
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/menus": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Daftar menu makanan sekali pesan yang dipublikasikan */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Daftar menu sekali pesan tersedia */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            name: string;
                            description: string | null;
                            price: number;
                            imagePath: string | null;
                            isPublished: boolean;
                            createdAt: string;
                            updatedAt: string;
                        }[];
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/menus/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Detail menu makanan sekali pesan */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Detail menu sekali pesan */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            name: string;
                            description: string | null;
                            price: number;
                            imagePath: string | null;
                            isPublished: boolean;
                            createdAt: string;
                            updatedAt: string;
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Menu tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/menus": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Daftar seluruh menu sekali pesan (Admin) */
        get: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Daftar seluruh menu sekali pesan */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            name: string;
                            description: string | null;
                            price: number;
                            imagePath: string | null;
                            isPublished: boolean;
                            createdAt: string;
                            updatedAt: string;
                        }[];
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        put?: never;
        /** Buat menu sekali pesan baru (Admin) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        name: string;
                        description?: string | null;
                        price: number;
                        /** @default false */
                        isPublished?: boolean;
                    };
                };
            };
            responses: {
                /** @description Menu berhasil dibuat */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            name: string;
                            description: string | null;
                            price: number;
                            imagePath: string | null;
                            isPublished: boolean;
                            createdAt: string;
                            updatedAt: string;
                        };
                    };
                };
                /** @description Input tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/menus/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** Hapus menu sekali pesan (Admin) */
        delete: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Menu berhasil dihapus */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            message: string;
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Menu tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        options?: never;
        head?: never;
        /** Perbarui menu sekali pesan (Admin) */
        patch: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        name?: string;
                        description?: string | null;
                        price?: number;
                        /** @default false */
                        isPublished?: boolean;
                    };
                };
            };
            responses: {
                /** @description Menu berhasil diperbarui */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            name: string;
                            description: string | null;
                            price: number;
                            imagePath: string | null;
                            isPublished: boolean;
                            createdAt: string;
                            updatedAt: string;
                        };
                    };
                };
                /** @description Input tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Menu tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        trace?: never;
    };
    "/api/v1/admin/menus/{id}/photo": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Unggah foto menu sekali pesan (Admin) */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path: {
                    id: string;
                };
                cookie?: never;
            };
            requestBody?: never;
            responses: {
                /** @description Foto menu berhasil diunggah */
                200: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            id: string;
                            name: string;
                            description: string | null;
                            price: number;
                            imagePath: string | null;
                            isPublished: boolean;
                            createdAt: string;
                            updatedAt: string;
                        };
                    };
                };
                /** @description File foto tidak valid */
                400: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Tidak terautentikasi */
                401: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Akses ditolak */
                403: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
                /** @description Menu tidak ditemukan */
                404: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            error: {
                                code: string;
                                message: string;
                            };
                        };
                    };
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: never;
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export type operations = Record<string, never>;
