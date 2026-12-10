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
                            price: number;
                            menuName: string;
                            description?: string | null;
                            dailyQuota?: number | null;
                            packageItems: {
                                menuItemName: string;
                                itemPrice: number;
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
                            price: number;
                            menuName: string;
                            description?: string | null;
                            dailyQuota?: number | null;
                            packageItems: {
                                menuItemName: string;
                                itemPrice: number;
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
                        price: number;
                        menuName: string;
                        description?: string | null;
                        dailyQuota?: number | null;
                        packageItems: {
                            menuItemName: string;
                            itemPrice: number;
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
                            weeklyPackageId: string;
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
                                method: "QRIS" | "VA";
                                /** @enum {string} */
                                status: "PENDING" | "PAID" | "EXPIRED" | "FAILED" | "PARTIALLY_REFUNDED" | "REFUNDED";
                                amount: number;
                                providerRef: string | null;
                                expiredAt: string | null;
                                paidAt: string | null;
                                metadata?: unknown;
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
                            weeklyPackageId: string;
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
                                method: "QRIS" | "VA";
                                /** @enum {string} */
                                status: "PENDING" | "PAID" | "EXPIRED" | "FAILED" | "PARTIALLY_REFUNDED" | "REFUNDED";
                                amount: number;
                                providerRef: string | null;
                                expiredAt: string | null;
                                paidAt: string | null;
                                metadata?: unknown;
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
    "/api/v1/orders/{id}/pay": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Buat pembayaran QRIS atau Virtual Account untuk pesanan */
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
                        method: "QRIS" | "VA";
                        bank?: string | null;
                    };
                };
            };
            responses: {
                /** @description Pembayaran berhasil dibuat */
                201: {
                    headers: {
                        [name: string]: unknown;
                    };
                    content: {
                        "application/json": {
                            paymentId: string;
                            /** @enum {string} */
                            method: "QRIS" | "VA";
                            amount: number;
                            providerRef: string;
                            qrString: string | null;
                            vaNumber: string | null;
                            /** Format: date-time */
                            expiredAt: string;
                        };
                    };
                };
                /** @description Input tidak valid atau bank belum diisi untuk VA */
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
                /** @description Status pesanan tidak menunggu pembayaran atau pembayaran sudah ada */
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
